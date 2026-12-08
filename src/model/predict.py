"""
src/model/predict.py

Provides two entry points:
- predict_tax_due(): score ONE row at a time using the trained 13-feature model
- run_predictions(): batch pipeline that fetches businesses, applies the
  upgraded 13-feature cohort ML model (gb_model.pkl), and saves results to predictions
"""

import os
import numpy as np
import pandas as pd
from typing import Optional
from datetime import datetime
from sqlalchemy import text

from src.model.train import (
    get_database_engine,
    load_trained_model,
    normalize_cabuyao_barangay,
    normalize_permit_status,
)


# ------------------------------------------------------------------
# SINGLE ROW PREDICTION
# ------------------------------------------------------------------
def predict_tax_due(
    barangay: str,
    business_size: str,
    business_category: str,
    quarter: str,
    year: int,
    official_tax_due: float = 25000.0,
) -> Optional[float]:
    """
    Returns the model's predicted revenue for a single cohort/business entry.
    """
    model, _ = load_trained_model()
    if model is None:
        return None

    tax_val = float(official_tax_due)
    row = pd.DataFrame([{
        "year": int(year),
        "quarter": str(quarter).strip().upper(),
        "barangay": normalize_cabuyao_barangay(barangay),
        "business_size": str(business_size).strip().upper(),
        "Business_Count": 1,
        "Total_Assessment": tax_val,
        "Mean_Assessment": tax_val,
        "Min_Assessment": tax_val,
        "Max_Assessment": tax_val,
        "Std_Assessment": 0.0,
        "Log_Total_Assessment": float(np.log1p(tax_val)),
        "Status_New": 0,
        "Status_ReNew": 1,
    }])

    try:
        prediction = predict_amounts(model, row)[0]
        return float(max(prediction, 0.0))
    except Exception:
        return float(tax_val * 1.05)


def predict_amounts(model, frame):
    """Predicted collections in pesos for each cohort row. A model trained on
    the collection rate (paid / due, marked target_mode = "rate") is scaled
    by the cohort's tax due; older models predict pesos directly."""
    preds = np.asarray(model.predict(frame), dtype=float)
    if getattr(model, "target_mode", "amount") == "rate":
        preds = preds * frame["Total_Assessment"].to_numpy(dtype=float)
    return preds


# ------------------------------------------------------------------
# BATCH PIPELINE PREDICTIONS
# ------------------------------------------------------------------
def current_period():
    """Return (year, 'Qn') for today's date."""
    now = datetime.now()
    return now.year, f"Q{(now.month - 1) // 3 + 1}"


FALLBACK_RATIO = 1.05


def run_predictions(dry_run=False):
    """Score every business with the trained model and save the results.
    With dry_run=True nothing is written; the computed rows are returned."""
    print(">>> [ML] Step 1: Connecting to database...")
    engine = get_database_engine()

    with engine.begin() as conn:
        result = conn.execute(text("SELECT * FROM businesses"))
        rows = [dict(row) for row in result.mappings()]

    if not rows:
        print(">>> [ML] Warning: No business records found.")
        return {"message": "No business records available for prediction."}

    df = pd.DataFrame(rows)
    print(f">>> [ML] Step 2: Loaded {len(df):,} records.")

    default_year, default_quarter = current_period()
    df["barangay"] = df["barangay"].apply(normalize_cabuyao_barangay)
    df["business_size"] = df["business_size"].astype(str).str.strip().str.upper()
    df["business_category"] = df["business_category"].astype(str).str.strip().str.upper()
    df["year"] = pd.to_numeric(df.get("year", default_year), errors="coerce").fillna(default_year).astype(int)
    df["quarter"] = df.get("quarter", default_quarter).astype(str).str.strip().str.upper()
    df["official_tax_due"] = pd.to_numeric(df.get("official_tax_due", 0.0), errors="coerce").fillna(0.0)
    df["tax_paid"] = pd.to_numeric(df.get("tax_paid", 0.0), errors="coerce").fillna(0.0)
    df["status"] = df.get("compliance_status", pd.Series(["RENEW"] * len(df))).apply(normalize_permit_status)

    # Score cohorts using the trained 13-feature pipeline (gb_model.pkl)
    model, _ = load_trained_model()
    cohort_ratios = {}

    if model is not None:
        try:
            cohort_df = (
                df.groupby(["year", "quarter", "barangay", "business_size"])
                .agg(
                    Business_Count=("business_id", "count"),
                    Total_Assessment=("official_tax_due", "sum"),
                    Mean_Assessment=("official_tax_due", "mean"),
                    Min_Assessment=("official_tax_due", "min"),
                    Max_Assessment=("official_tax_due", "max"),
                    Std_Assessment=("official_tax_due", lambda x: float(np.std(x, ddof=0))),
                    Synthetic_Collection=("tax_paid", "sum"),
                    Status_New=("status", lambda x: (x == "NEW").sum()),
                    Status_ReNew=("status", lambda x: (x == "RENEW").sum()),
                )
                .reset_index()
            )
            cohort_df["Log_Total_Assessment"] = np.log1p(cohort_df["Total_Assessment"])
            preds = predict_amounts(model, cohort_df)
            for idx, r in cohort_df.iterrows():
                key = (int(r["year"]), str(r["quarter"]), str(r["barangay"]), str(r["business_size"]))
                denom = float(r["Total_Assessment"])
                pred_val = float(max(0.0, preds[idx]))
                cohort_ratios[key] = (pred_val / denom) if denom > 0 else 1.05
        except Exception as e:
            print(f">>> [ML] Note: Using baseline multiplier ({e})")

    group_cols = ["business_id", "barangay", "business_size", "business_category", "year", "quarter"]
    predictions_data = []

    for name, group in df.groupby(group_cols, sort=False):
        b_id, barangay, size, category, year, quarter = name
        avg_tax = float(group["official_tax_due"].mean())
        avg_paid = float(group["tax_paid"].mean())

        # Forecast = the model's predicted collections for this business's
        # cohort (year, quarter, barangay, size), shared out in proportion to
        # each business's assessment. Without a trained model, fall back to
        # tax due + 5%.
        ratio = cohort_ratios.get((int(year), str(quarter), str(barangay), str(size)), FALLBACK_RATIO)
        forecasted_revenue = avg_tax * ratio
        actual_collected = avg_paid

        # Tax gap and performance follow the paper (TG = A - C) and the model
        # study's export: measured against the tax due (assessment), not the
        # forecast. Not clipped at zero, so totals equal assessment minus
        # collections exactly; an overpayment shows as a negative gap.
        tax_due = avg_tax
        actual_tax_gap = tax_due - actual_collected
        tax_gap_percentage = (actual_tax_gap / tax_due * 100.0) if tax_due > 0 else 0.0
        performance_score = (actual_collected / tax_due * 100.0) if tax_due > 0 else 100.0

        predictions_data.append({
            "business_id": str(b_id),
            "barangay": str(barangay),
            "business_size": str(size),
            "business_category": str(category),
            "year": int(year),
            "quarter": str(quarter),
            "forecasted_revenue": round(forecasted_revenue, 2),
            "tax_due": round(tax_due, 2),
            "actual_collected": round(actual_collected, 2),
            "actual_tax_gap": round(actual_tax_gap, 2),
            "tax_gap_percentage": round(tax_gap_percentage, 2),
            "performance_score": round(performance_score, 2),
        })

    source = "trained model" if cohort_ratios else f"fallback (tax due x {FALLBACK_RATIO})"
    print(f">>> [ML] Step 3: Generated {len(predictions_data):,} prediction records using the {source}.")

    if dry_run:
        return {"rows": predictions_data, "source": source}

    chunk_size = 1000
    periods = sorted({(p["year"], p["quarter"]) for p in predictions_data})

    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE predictions ADD COLUMN IF NOT EXISTS tax_due NUMERIC"))
        for year, quarter in periods:
            conn.execute(
                text("DELETE FROM predictions WHERE year = :year AND quarter = :quarter"),
                {"year": year, "quarter": quarter},
            )

        for i in range(0, len(predictions_data), chunk_size):
            chunk = predictions_data[i:i + chunk_size]
            conn.execute(text("""
                INSERT INTO predictions (
                    business_id, barangay, business_size, business_category, year, quarter,
                    forecasted_revenue, tax_due, actual_collected, actual_tax_gap, tax_gap_percentage, performance_score
                ) VALUES (
                    :business_id, :barangay, :business_size, :business_category, :year, :quarter,
                    :forecasted_revenue, :tax_due, :actual_collected, :actual_tax_gap, :tax_gap_percentage, :performance_score
                )
            """), chunk)
            print(
                f">>> Progress: {min(i + chunk_size, len(predictions_data)):,}/{len(predictions_data):,} rows committed.",
                flush=True,
            )

    print(">>> [ML] Step 4: Prediction pipeline finished successfully!")
    return {"message": f"Successfully generated and saved {len(predictions_data):,} predictions using the {source}."}