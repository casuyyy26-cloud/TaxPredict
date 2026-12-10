"""
Dataset preparation shared by the app's importer and the Colab notebook.

1. Column names: recognises the names used in BPLO exports
   ("Business Identification Number", "Total Assessment", "Status", ...).
2. Values: barangay names fixed to the 18 official names, PSIC categories
   mapped to the app's short categories, permit status to RENEW / NEW.
3. Quarters: when a file has one row per business per YEAR, each row is
   given one quarter, as in the thesis model study (see assign_quarters).

Only pandas and the standard library are used, so this file can be copied
into Google Colab unchanged.
"""

import re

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
# The same rule as the thesis model study (TaxPredict_Model_Study.ipynb, Run I:
# "Deterministic RA 7160 Seasonal Quarter Disaggregation"). Each yearly record
# is given ONE quarter, so the row count and every yearly total stay as in the
# file. Records are sorted by year, barangay, size, status and assessment
# (largest first); within each year x barangay x size x status group they
# take quarters in turn from a 20-step cycle:
#   RENEW: 45% Q1 (January renewal peak), 20% Q2, 20% Q3, 15% Q4
#   NEW:   20% Q1, 30% Q2, 30% Q3, 20% Q4
# There is no randomness: the same file always gives the same quarters, and
# the groups match the ones the paper's model was trained and tested on.
RENEW_CYCLE = ["Q1", "Q2", "Q3", "Q4", "Q1", "Q2", "Q3", "Q1", "Q4", "Q1",
               "Q2", "Q3", "Q1", "Q4", "Q1", "Q2", "Q3", "Q1", "Q1", "Q1"]
NEW_CYCLE = ["Q2", "Q3", "Q1", "Q4", "Q2", "Q3", "Q1", "Q4", "Q2", "Q3",
             "Q2", "Q3", "Q1", "Q4", "Q2", "Q3", "Q1", "Q4", "Q2", "Q3"]
GROUP_KEYS = ["year", "barangay", "business_size", "compliance_status"]


def assign_quarters(df):
    """Give every yearly record one quarter (rule above). Rows come back in
    the sorted order the rule uses."""
    d = df.copy()
    d["_due"] = pd.to_numeric(d["official_tax_due"], errors="coerce")
    d = d.sort_values(by=GROUP_KEYS + ["_due"], ascending=[True, True, True, True, False]).reset_index(drop=True)
    quarters = pd.Series(index=d.index, dtype="object")
    for _, grp in d.groupby(GROUP_KEYS, sort=False):
        cycle = NEW_CYCLE if grp["compliance_status"].iloc[0] == "NEW" else RENEW_CYCLE
        quarters.loc[grp.index] = [cycle[i % len(cycle)] for i in range(len(grp))]
    d["quarter"] = quarters
    return d.drop(columns=["_due"])


# ---------------------------------------------------------------------------
# 4. Business IDs that are only row numbers
# ---------------------------------------------------------------------------
# Some exports number the records 1..N again every year, so "3773" in 2025 and
# "3773" in 2026 are different businesses. Kept as they are, they would be
# merged into one business across years. When every year's IDs are exactly
# 1..N, each ID gets its year in front: 3773 in 2025 becomes "2025-03773".
# Real IDs (anything else) are left unchanged.
def ids_are_row_numbers(df):
    if not {"business_id", "year"}.issubset(df.columns) or df.empty:
        return False
    for _, grp in df.groupby("year"):
        ids = pd.to_numeric(grp["business_id"], errors="coerce")
        if ids.isna().any() or sorted(ids.astype(int)) != list(range(1, len(grp) + 1)):
            return False
    return True


def year_scoped_ids(df):
    df = df.copy()
    df["business_id"] = [f"{int(y)}-{int(float(i)):05d}" for i, y in zip(df["business_id"], df["year"])]
    return df


def prepare_dataset(df):
    """Standardize names and values; add quarters if the file is yearly.
    Returns (dataframe, notes) where notes describe what was done."""
    notes = []
    df = normalize_values(standardize_columns(df))
    if ids_are_row_numbers(df):
        df = year_scoped_ids(df)
        notes.append("The business IDs are row numbers that restart every year, so each ID was given its "
                     "year (for example 2025-00001) to keep different years' businesses apart.")
    if "quarter" not in df.columns or df["quarter"].isin(["NAN", "NONE", ""]).all():
        needed = set(GROUP_KEYS) | {"official_tax_due"}
        if needed.issubset(df.columns):
            df = assign_quarters(df.drop(columns=["quarter"], errors="ignore"))
            notes.append(f"The file has yearly records, so each of its {len(df):,} rows was given a quarter "
                         "(RA 7160 renewal pattern, as in the model study). Yearly totals are unchanged.")
    return df, notes


def unknown_barangays(df):
    if "barangay" not in df.columns:
        return []
    return sorted({b for b in df["barangay"].dropna().unique() if b not in BARANGAYS})
