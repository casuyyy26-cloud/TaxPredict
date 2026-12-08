"""
Dataset preparation shared by the app's importer and the Colab notebook.

1. Column names: recognises the names used in BPLO exports
   ("Business Identification Number", "Total Assessment", "Status", ...).
2. Values: barangay names fixed to the 18 official names, PSIC categories
   mapped to the app's short categories, permit status to RENEW / NEW.
3. Quarters: when a file has one row per business per YEAR, each row is
   turned into quarterly rows (see synthesize_quarters).

Only pandas and the standard library are used, so this file can be copied
into Google Colab unchanged.
"""

import re
import zlib

import pandas as pd

QUARTERS = ["Q1", "Q2", "Q3", "Q4"]

# ---------------------------------------------------------------------------
# 1. Column names
# ---------------------------------------------------------------------------
COLUMN_ALIASES = {
    "business_id": ["business_id", "business_identification_number", "business_identification_no",
                    "business_id_number", "business_number", "business_no", "bin", "id"],
    "barangay": ["barangay", "brgy", "barangay_name"],
    "business_size": ["business_size", "size", "business_scale"],
    "business_category": ["business_category", "category", "line_of_business", "psic_section", "industry"],
    "year": ["year", "tax_year", "assessment_year"],
    "quarter": ["quarter", "qtr", "period"],
    "official_tax_due": ["official_tax_due", "total_assessment", "assessment", "tax_due",
                         "assessed_tax", "amount_due", "total_tax_due"],
    "tax_paid": ["tax_paid", "amount_paid", "total_paid", "paid", "collection", "collected"],
    "compliance_status": ["compliance_status", "status", "permit_status", "business_status", "application_type"],
}


def _clean_header(name):
    s = str(name).replace("﻿", "").strip().lower()
    s = re.sub(r"[^a-z0-9]+", "_", s)
    return s.strip("_")


def standardize_columns(df):
    """Rename recognised columns to the app's names; others are kept as-is."""
    df = df.copy()
    df.columns = [_clean_header(c) for c in df.columns]
    rename = {}
    for target, aliases in COLUMN_ALIASES.items():
        if target in df.columns:
            continue
        for alias in aliases:
            if alias in df.columns and alias not in rename:
                rename[alias] = target
                break
    return df.rename(columns=rename)


# ---------------------------------------------------------------------------
# 2. Values
# ---------------------------------------------------------------------------
BARANGAYS = [
    "BACLARAN", "BANAY-BANAY", "BANLIC", "BIGAA", "BUTONG", "CASILE", "DIEZMO", "GULOD", "MAMATID",
    "MARINIG", "NIUGAN", "PITTLAND", "PULO", "SALA", "SAN ISIDRO", "BARANGAY UNO", "BARANGAY DOS",
    "BARANGAY TRES",
]
_BARANGAY_FIXES = {"BANAYBANAY": "BANAY-BANAY", "BANAY BANAY": "BANAY-BANAY", "INIUGAN": "NIUGAN",
                   "POBLACION UNO": "BARANGAY UNO", "POBLACION DOS": "BARANGAY DOS",
                   "POBLACION TRES": "BARANGAY TRES"}


def normalize_barangay(value):
    """'BARANGAY DOS (P' -> 'BARANGAY DOS', 'Banaybanay' -> 'BANAY-BANAY'."""
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return None
    s = str(value).strip().upper()
    s = re.sub(r"\s*\(.*$", "", s)            # cut "(POBLACION)" and truncated "(P"
    s = re.sub(r"^(BRGY\.?|BGY\.?)\s+", "", s)
    s = re.sub(r"\s+", " ", s).strip()
    return _BARANGAY_FIXES.get(s, s)


# PSIC 2009 sections -> the app's short categories. Edit here to change a mapping.
PSIC_TO_SHORT = {
    "AGRICULTURE, FORESTRY AND FISHING": "AGRICULTURE",
    "MINING AND QUARRYING": "OTHER SERVICES",
    "MANUFACTURING": "MANUFACTURING",
    "ELECTRICITY, GAS, STEAM AND AIR CONDITIONING SUPPLY": "OTHER SERVICES",
    "WATER SUPPLY; SEWERAGE, WASTE MANAGEMENT AND REMEDIATION ACTIVITIES": "OTHER SERVICES",
    "CONSTRUCTION": "CONSTRUCTION",
    "WHOLESALE AND RETAIL TRADE; REPAIR OF MOTOR VEHICLES AND MOTORCYCLES": "RETAIL TRADE",
    "TRANSPORTATION AND STORAGE": "TRANSPORTATION",
    "ACCOMMODATION AND FOOD SERVICE ACTIVITIES": "FOOD SERVICE",
    "INFORMATION AND COMMUNICATION": "SERVICES",
    "FINANCIAL AND INSURANCE ACTIVITIES": "FINANCIAL SERVICES",
    "REAL ESTATE ACTIVITIES": "REAL ESTATE",
    "PROFESSIONAL, SCIENTIFIC AND TECHNICAL ACTIVITIES": "SERVICES",
    "ADMINISTRATIVE AND SUPPORT SERVICE ACTIVITIES": "SERVICES",
    "PUBLIC ADMINISTRATION AND DEFENSE; COMPULSORY SOCIAL SECURITY": "OTHER SERVICES",
    "EDUCATION": "EDUCATION SERVICES",
    "HUMAN HEALTH AND SOCIAL WORK ACTIVITIES": "HEALTH SERVICES",
    "ARTS, ENTERTAINMENT AND RECREATION": "AMUSEMENT/RECREATION",
    "OTHER SERVICE ACTIVITIES": "OTHER SERVICES",
    "ACTIVITIES OF HOUSEHOLDS AS EMPLOYERS; UNDIFFERENTIATED GOODS- AND SERVICES-PRODUCING "
    "ACTIVITIES OF HOUSEHOLDS FOR OWN USE": "OTHER SERVICES",
    "ACTIVITIES OF EXTRA-TERRITORIAL ORGANIZATIONS AND BODIES": "OTHER SERVICES",
}


def normalize_category(value):
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return "OTHER SERVICES"
    s = re.sub(r"\s+", " ", str(value).strip().upper())
    return PSIC_TO_SHORT.get(s, s)


def normalize_status(value):
    """Permit status as RENEW or NEW (legacy FULL/PARTIAL = RENEW, DELINQUENT = NEW)."""
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return "RENEW"
    s = str(value).strip().upper()
    if "RENEW" in s or s in ("FULL", "PARTIAL"):
        return "RENEW"
    if "NEW" in s or s == "DELINQUENT":
        return "NEW"
    return "RENEW"


def normalize_values(df):
    df = df.copy()
    if "business_id" in df.columns:
        df["business_id"] = df["business_id"].map(lambda v: None if pd.isna(v) else str(v).strip().removesuffix(".0"))
    if "barangay" in df.columns:
        df["barangay"] = df["barangay"].map(normalize_barangay)
    if "business_size" in df.columns:
        df["business_size"] = df["business_size"].astype(str).str.strip().str.upper()
    if "business_category" in df.columns:
        df["business_category"] = df["business_category"].map(normalize_category)
    if "quarter" in df.columns:
        df["quarter"] = df["quarter"].astype(str).str.strip().str.upper().map(
            lambda q: f"Q{q}" if q in ("1", "2", "3", "4") else q)
    if "year" in df.columns:
        df["year"] = pd.to_numeric(df["year"], errors="coerce").astype("Int64")
    for col in ("official_tax_due", "tax_paid"):
        if col in df.columns:
            df[col] = pd.to_numeric(
                df[col].astype(str).str.replace(r"[^0-9.\-]", "", regex=True), errors="coerce")
    df["compliance_status"] = (df["compliance_status"] if "compliance_status" in df.columns
                               else pd.Series([None] * len(df), index=df.index)).map(normalize_status)
    return df


# ---------------------------------------------------------------------------
# 3. Quarters from yearly records
# ---------------------------------------------------------------------------
# Under the Local Government Code (RA 7160, Sec. 165) business tax is paid
# either in full by January 20 or in four equal quarterly installments
# (due by Jan 20, Apr 20, Jul 20 and Oct 20). Each business-year is turned
# into quarterly rows following that schedule:
#
#   * A business pays either ANNUALLY (whole year in its first quarter) or in
#     QUARTERLY installments. ANNUAL_PAYER_SHARE sets how many pay annually.
#   * RENEW businesses start in Q1. NEW businesses register in a random
#     quarter (NEW_START_WEIGHTS); their tax is due from that quarter on.
#   * Payments go to the earliest installments first, so a business that
#     paid only part of its tax has its unpaid amount in the later quarters.
#   * Yearly totals of tax due and tax paid are kept exactly.
#
# The choice for each business is random but fixed (seeded by business id and
# year), so the same file always gives the same quarters. ANNUAL_PAYER_SHARE
# and NEW_START_WEIGHTS are assumptions: if the City Treasurer's quarterly
# collection reports are available, adjust them until the quarterly totals
# match those reports.
ANNUAL_PAYER_SHARE = 0.60
NEW_START_WEIGHTS = [0.25, 0.25, 0.25, 0.25]


def _rng_unit(*parts):
    """A fixed pseudo-random number in [0, 1) for the given values."""
    return (zlib.crc32("|".join(str(p) for p in parts).encode()) & 0xFFFFFFFF) / 2 ** 32


def _split_cents(total, weights):
    """Split `total` by `weights` in whole centavos, summing exactly to total."""
    cents = int(round(float(total) * 100))
    wsum = sum(weights)
    if wsum <= 0:
        return [0.0] * len(weights)
    parts = [int(cents * w / wsum) for w in weights]
    parts[max(range(len(weights)), key=lambda i: weights[i])] += cents - sum(parts)
    return [p / 100 for p in parts]


def quarterize_record(business_id, year, status, tax_due, tax_paid,
                      annual_payer_share=ANNUAL_PAYER_SHARE, new_start_weights=NEW_START_WEIGHTS):
    """Return [(quarter, due, paid), ...] for one business-year."""
    tax_due = max(0.0, float(tax_due or 0))
    tax_paid = max(0.0, float(tax_paid or 0))

    start = 0
    if status == "NEW":
        u, acc = _rng_unit(business_id, year, "start"), 0.0
        total_w = sum(new_start_weights)
        for i, w in enumerate(new_start_weights):
            acc += w / total_w
            if u < acc:
                start = i
                break
        else:
            start = 3

    annual = _rng_unit(business_id, year, "mode") < annual_payer_share
    if annual:
        due_weights = [1.0 if i == start else 0.0 for i in range(4)]
    else:
        due_weights = [1.0 if i >= start else 0.0 for i in range(4)]
    due = _split_cents(tax_due, due_weights)

    # Payments fill installments in order; anything paid beyond the total due
    # (advance payment or surcharge) is counted in the first quarter.
    paid, left = [0.0] * 4, int(round(tax_paid * 100))
    for i in range(4):
        take = min(left, int(round(due[i] * 100)))
        paid[i] = take / 100
        left -= take
    paid[start] = round(paid[start] + left / 100, 2)

    return [(QUARTERS[i], due[i], paid[i]) for i in range(4) if due_weights[i] > 0 or paid[i] > 0]


def synthesize_quarters(df, **kwargs):
    """Turn one-row-per-year records into one row per quarter."""
    out = []
    for rec in df.to_dict(orient="records"):
        for quarter, due, paid in quarterize_record(
                rec["business_id"], rec["year"], rec.get("compliance_status", "RENEW"),
                rec.get("official_tax_due"), rec.get("tax_paid"), **kwargs):
            out.append({**rec, "quarter": quarter, "official_tax_due": due, "tax_paid": paid})
    return pd.DataFrame(out, columns=list(df.columns) + (["quarter"] if "quarter" not in df.columns else []))


def prepare_dataset(df, **kwargs):
    """Standardize names and values; add quarters if the file is yearly.
    Returns (dataframe, notes) where notes describe what was done."""
    notes = []
    df = normalize_values(standardize_columns(df))
    if "quarter" not in df.columns or df["quarter"].isin(["NAN", "NONE", ""]).all():
        needed = {"business_id", "year", "official_tax_due", "tax_paid"}
        if needed.issubset(df.columns):
            before = len(df)
            df = synthesize_quarters(df.drop(columns=["quarter"], errors="ignore"), **kwargs)
            notes.append(f"The file has yearly records, so {before:,} yearly rows were split into "
                         f"{len(df):,} quarterly rows (yearly totals unchanged).")
    return df, notes


def unknown_barangays(df):
    if "barangay" not in df.columns:
        return []
    return sorted({b for b in df["barangay"].dropna().unique() if b not in BARANGAYS})
