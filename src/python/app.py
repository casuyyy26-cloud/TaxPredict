import sys
import os
import json
import pandas as pd
from dotenv import load_dotenv

# Fix for ModuleNotFoundError: Add the root 'taxpredict' folder to Python's path
current_dir = os.path.dirname(os.path.abspath(__file__))
root_dir = os.path.abspath(os.path.join(current_dir, '../../'))
sys.path.insert(0, root_dir)

# Load the .env file from the root folder
load_dotenv(os.path.join(root_dir, ".env"))

from flask import Flask, request, jsonify
from flask_cors import CORS
from sqlalchemy import create_engine, text
from sqlalchemy.pool import NullPool
from sqlalchemy.engine import URL, make_url
from werkzeug.security import check_password_hash, generate_password_hash

from src.model.predict import run_predictions
from src.utils.clean_dataset import clean_dataset, validate_dataset, build_stats, read_uploaded_file


app = Flask(__name__)
CORS(app)


# ------------------------------------------------------------------
# DATABASE CONNECTION (Supports Supabase Session Pooler URI & .env)
# ------------------------------------------------------------------
LOCAL_HOSTS = ("127.0.0.1", "localhost", "::1")


def build_database_url():
    # Prefer DATABASE_URL first (e.g., Supabase Session Pooler URI on Vercel)
    url = os.environ.get("DATABASE_URL")
    if url:
        if url.startswith("postgres://"):
            url = url.replace("postgres://", "postgresql+psycopg2://", 1)
        elif url.startswith("postgresql://"):
            url = url.replace("postgresql://", "postgresql+psycopg2://", 1)
        return url

    password = os.environ.get("DB_PASSWORD")
    if password:
        return URL.create(
            "postgresql+psycopg2",
            username=os.environ.get("DB_USER", "postgres"),
            password=password,
            host=os.environ.get("DB_HOST", "db.atfxhnibxmjtcdlfxqux.supabase.co"),
            port=int(os.environ.get("DB_PORT", 5432)),
            database=os.environ.get("DB_NAME", "postgres"),
        )

    raise RuntimeError(
        "DATABASE_URL or DB_PASSWORD is missing. Set DATABASE_URL (Supabase Session Pooler URI) "
        "or create a .env file with DB_PASSWORD=your-database-password"
    )


DATABASE_URL = make_url(build_database_url())
engine = create_engine(
    DATABASE_URL,
    echo=os.environ.get("SQL_ECHO") == "1",
    poolclass=NullPool,
    connect_args={
        "sslmode": "prefer" if DATABASE_URL.host in LOCAL_HOSTS else "require",
        "connect_timeout": 10,
    },
)
print(f"Database: {DATABASE_URL.host}:{DATABASE_URL.port}/{DATABASE_URL.database} as {DATABASE_URL.username}")


REQUIRED_FIELDS = [
    "business_id", "business_size", "business_category", "barangay",
    "year", "quarter", "official_tax_due", "tax_paid", "compliance_status",
]

ALL_PAGE_IDS = [
    "analytics",
    "districts",
    "ingestion",
    "heatmap",
    "reports",
    "personnel",
    "about",
]

DEFAULT_PERSONNEL_PAGES = [
    "analytics",
    "districts",
    "ingestion",
    "heatmap",
    "reports",
    "about",
]

READ_ONLY_ALLOWED_POST_PATHS = {
    "/api/login",
    "/api/stats/count-by",
    "/api/stats/barangay-size",
}


# ------------------------------------------------------------------
# VIEWER READ-ONLY GUARD (Enforces X-Viewer-Mode header)
# ------------------------------------------------------------------
@app.before_request
def enforce_viewer_read_only():
    if request.method in ("POST", "PUT", "PATCH", "DELETE"):
        if request.path in READ_ONLY_ALLOWED_POST_PATHS:
            return None
        viewer_mode = request.headers.get("X-Viewer-Mode", "").strip().lower()
        user_role = request.headers.get("X-User-Role", "").strip().lower()
        if viewer_mode == "true" or user_role == "viewer":
            return jsonify({
                "status": "error",
                "message": "Read-only Viewer mode is restricted from modifying records or running system actions.",
            }), 403
    return None


def _normalize_role(raw_role):
    role = (raw_role or "").strip().lower()
    if role in ("head_of_office", "admin"):
        return "head_of_office"
    if role in ("personnel", "lgu", "officer"):
        return "personnel"
    return role or "personnel"


def _parse_allowed_pages(raw_pages, role):
    if role == "head_of_office":
        return list(ALL_PAGE_IDS)
    if not raw_pages:
        return list(DEFAULT_PERSONNEL_PAGES)
    if isinstance(raw_pages, list):
        pages = [str(p).strip() for p in raw_pages if str(p).strip()]
    else:
        try:
            parsed = json.loads(str(raw_pages))
            pages = [str(p).strip() for p in parsed] if isinstance(parsed, list) else []
        except ValueError:
            pages = [p.strip() for p in str(raw_pages).split(",") if p.strip()]
    if "about" not in pages:
        pages.append("about")
    return pages or list(DEFAULT_PERSONNEL_PAGES)


def _get_users_table_columns(conn):
    result = conn.execute(text("""
        SELECT column_name
        FROM information_schema.columns
        WHERE table_name = 'users'
    """))
    return {row[0] for row in result}


@app.route("/api/health", methods=["GET"])
def health():
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return jsonify({"status": "ok", "database": "connected"}), 200
    except Exception as e:
        app.logger.exception("Database connection failed")
        reason = str(getattr(e, "orig", e)).strip()
        return jsonify({"status": "error", "database": "unreachable", "message": reason}), 503


def _paginated_query(base_select, engine, page, limit, count_sql, params=None):
    with engine.begin() as conn:
        if limit is not None:
            offset = (page - 1) * limit
            result = conn.execute(
                text(f"{base_select} LIMIT :limit OFFSET :offset"),
                {**(params or {}), "limit": limit, "offset": offset},
            )
        else:
            result = conn.execute(text(base_select), params or {})
        rows = [dict(row) for row in result.mappings()]
        total = conn.execute(text(count_sql), params or {}).scalar()
    return rows, total


def _error(e, status=500):
    app.logger.exception("Request failed")
    return jsonify({"message": str(getattr(e, "orig", e)).strip()}), status


@app.route("/api/businesses", methods=["GET"])
def get_businesses():
    try:
        page = int(request.args.get("page", 1))
        limit_param = request.args.get("limit")
        limit = int(limit_param) if limit_param is not None else None

        rows, total = _paginated_query(
            "SELECT * FROM businesses ORDER BY business_id, year, quarter",
            engine, page, limit,
            "SELECT COUNT(*) FROM businesses",
        )
        return jsonify({"rows": rows, "page": page, "limit": limit, "total": total}), 200
    except Exception as e:
        return _error(e)


@app.route("/api/businesses/stats-summary", methods=["GET"])
def get_businesses_stats_summary():
    try:
        with engine.begin() as conn:
            result = conn.execute(text("SELECT * FROM businesses"))
            rows = [dict(row) for row in result.mappings()]
        if not rows:
            return jsonify({"status": "success", "stats": {}, "total": 0}), 200
        df = pd.DataFrame(rows)
        stats = build_stats(df)
        return jsonify({"status": "success", "stats": stats, "total": len(df)}), 200
    except Exception as e:
        return _error(e)


def _upsert_businesses(rows):
    skipped = []
    valid_rows = []

    for i, row in enumerate(rows):
        missing = [f for f in REQUIRED_FIELDS if row.get(f) in (None, "")]
        if missing:
            skipped.append({"row": i, "missing": missing})
        else:
            valid_rows.append(row)

    inserted = 0
    if valid_rows:
        chunk_size = 250
        for i in range(0, len(valid_rows), chunk_size):
            chunk = valid_rows[i:i + chunk_size]
            with engine.begin() as conn:
                conn.execute(text("""
                    INSERT INTO businesses (
                        business_id, business_size, business_category, barangay,
                        year, quarter, official_tax_due, tax_paid, compliance_status
                    ) VALUES (
                        :business_id, :business_size, :business_category, :barangay,
                        :year, :quarter, :official_tax_due, :tax_paid, :compliance_status
                    )
                    ON CONFLICT (business_id, year, quarter)
                    DO UPDATE SET
                        business_size = EXCLUDED.business_size,
                        business_category = EXCLUDED.business_category,
                        barangay = EXCLUDED.barangay,
                        official_tax_due = EXCLUDED.official_tax_due,
                        tax_paid = EXCLUDED.tax_paid,
                        compliance_status = EXCLUDED.compliance_status
                """), chunk)
            inserted += len(chunk)
            print(f">>> Chunk uploaded... ({inserted} rows saved so far)")

    return inserted, skipped


@app.route("/api/businesses/import", methods=["POST"])
def import_businesses():
    try:
        payload = request.get_json(silent=True)
        if not payload:
            return jsonify({"message": "No data received"}), 400
        rows = payload.get("businesses") if isinstance(payload, dict) else payload
        if not rows or not isinstance(rows, list):
            return jsonify({"message": "No business records found"}), 400

        inserted, skipped = _upsert_businesses(rows)

        return jsonify({
            "status": "success",
            "message": f"{inserted} records saved. {len(skipped)} skipped.",
            "rows_uploaded": inserted,
            "rows_skipped": skipped,
        }), 200
    except Exception as e:
        return _error(e)


@app.route("/api/businesses/preview", methods=["POST"])
def preview_businesses_file():
    try:
        if "file" not in request.files:
            return jsonify({"message": "No file uploaded."}), 400

        file_storage = request.files["file"]
        if not file_storage.filename:
            return jsonify({"message": "No file selected."}), 400

        raw_df = read_uploaded_file(file_storage)
        cleaned_df = clean_dataset(raw_df)

        return jsonify({
            "status": "success",
            "total_rows": int(len(cleaned_df)),
            "available_sizes": sorted(cleaned_df["business_size"].dropna().unique().tolist()),
            "available_categories": sorted(cleaned_df["business_category"].dropna().unique().tolist()),
            "size_category_pairs": cleaned_df[["business_size", "business_category"]].to_dict(orient="records"),
        }), 200
    except ValueError as e:
        return jsonify({"message": str(e)}), 400
    except Exception as e:
        return _error(e)


def _parse_filter(value):
    text_value = (value or "ALL").strip()
    if text_value.startswith("["):
        try:
            items = [str(v) for v in json.loads(text_value)]
        except ValueError:
            items = []
    else:
        items = [text_value]
    items = [i.strip().upper() for i in items if i.strip()]
    return [] if (not items or "ALL" in items) else items


@app.route("/api/businesses/upload", methods=["POST"])
def upload_businesses_file():
    print("\n>>> 1. NEW UPLOAD REQUEST RECEIVED FROM FRONTEND")
    try:
        if "file" not in request.files:
            return jsonify({"message": "No file uploaded."}), 400

        file_storage = request.files["file"]
        print(f">>> 2. Reading Excel file: {file_storage.filename}")

        filters = {
            "business_size": _parse_filter(request.form.get("business_size")),
            "business_category": _parse_filter(request.form.get("business_category")),
            "barangay": _parse_filter(request.form.get("barangay")),
            "compliance_status": _parse_filter(request.form.get("compliance_status")),
        }

        raw_df = read_uploaded_file(file_storage)
        cleaned_df = clean_dataset(raw_df)
        print(">>> 3. File parsed and cleaned successfully")

        for column, values in filters.items():
            if values and column in cleaned_df.columns:
                cleaned_df = cleaned_df[cleaned_df[column].isin(values)]

        if cleaned_df.empty:
            return jsonify({"message": "No rows match the selected filters."}), 400

        validation_errors = validate_dataset(cleaned_df)
        if validation_errors:
            return jsonify({
                "status": "error",
                "message": "Dataset validation failed.",
                "errors": validation_errors[:200],
            }), 400

        rows = cleaned_df.to_dict(orient="records")
        for row in rows:
            for k, v in row.items():
                if pd.isna(v):
                    row[k] = None

            row["year"] = int(row["year"]) if row.get("year") else None
            for key in ("official_tax_due", "tax_paid"):
                if row.get(key) is not None:
                    row[key] = float(row[key])

        print(">>> 4. Attempting database insert...")
        inserted, skipped = _upsert_businesses(rows)
        print(f">>> 5. DATABASE INSERT SUCCESS! {inserted} rows saved.")

        stats = build_stats(cleaned_df)

        return jsonify({
            "status": "success",
            "message": f"{inserted} records cleaned, saved, and ready.",
            "rows_uploaded": inserted,
            "rows_skipped": skipped,
            "stats": stats,
        }), 200
    except ValueError as e:
        return jsonify({"message": str(e)}), 400
    except Exception as e:
        print(f">>> !!! CRASH ERROR: {e}")
        return _error(e)


@app.route("/api/businesses/<business_id>", methods=["DELETE"])
def delete_business(business_id):
    try:
        year = request.args.get("year")
        quarter = request.args.get("quarter")

        if year and quarter:
            sql = text("""
                DELETE FROM businesses
                WHERE business_id = :business_id AND year = :year AND quarter = :quarter
            """)
            params = {"business_id": business_id, "year": int(year), "quarter": quarter}
        else:
            sql = text("DELETE FROM businesses WHERE business_id = :business_id")
            params = {"business_id": business_id}

        with engine.begin() as conn:
            result = conn.execute(sql, params)

        return jsonify({
            "status": "success",
            "message": f"Deleted {result.rowcount} record(s) for {business_id}.",
            "rows_deleted": result.rowcount,
        }), 200
    except Exception as e:
        return _error(e)


@app.route("/api/predictions/generate", methods=["POST"])
def generate_predictions():
    print("\n>>> [1/3] ML PREDICTION TRIGGERED: Starting model training...")
    try:
        from src.model.train import train_and_save_model
        train_and_save_model()

        print(">>> [2/3] Executing pipeline and processing forecasts...")
        result = run_predictions()
        print(">>> [3/3] SUCCESS: Predictions computed and saved to database.")
        return jsonify({"status": "success", **result}), 200
    except Exception as e:
        app.logger.exception("Prediction run failed")
        return jsonify({"status": "error", "message": str(getattr(e, "orig", e)).strip()}), 500


@app.route("/api/predictions", methods=["GET"])
def get_predictions():
    try:
        page = int(request.args.get("page", 1))
        limit_param = request.args.get("limit")
        limit = int(limit_param) if limit_param is not None else None

        year = request.args.get("year")
        quarter = request.args.get("quarter")
        business_size = request.args.get("business_size")

        base_select = "SELECT * FROM predictions WHERE 1=1"
        count_sql = "SELECT COUNT(*) FROM predictions WHERE 1=1"
        params = {}

        if year:
            base_select += " AND year = :year"
            count_sql += " AND year = :year"
            params["year"] = int(year)

        if quarter:
            base_select += " AND quarter = :quarter"
            count_sql += " AND quarter = :quarter"
            params["quarter"] = quarter

        if business_size:
            base_select += " AND business_size = :business_size"
            count_sql += " AND business_size = :business_size"
            params["business_size"] = business_size.upper()

        base_select += " ORDER BY prediction_id"

        rows, total = _paginated_query(base_select, engine, page, limit, count_sql, params)

        return jsonify({
            "rows": rows, "predictions": rows,
            "page": page, "limit": limit, "total": total,
        }), 200
    except Exception as e:
        return _error(e)


@app.route("/api/districts", methods=["GET"])
def get_districts():
    try:
        page = int(request.args.get("page", 1))
        limit = int(request.args.get("limit", 50))
        offset = (page - 1) * limit

        year = request.args.get("year")
        quarter = request.args.get("quarter")
        business_size = request.args.get("business_size")

        base_sql = """
            SELECT
                p.barangay,
                COUNT(DISTINCT p.business_id) AS businesses,
                SUM(p.actual_tax_gap) / 1000000.0 AS actual_tax_gap,
                SUM(p.actual_collected) / 1000000.0 AS actual_collected,
                SUM(p.forecasted_revenue) / 1000000.0 AS forecasted_revenue,
                AVG(p.performance_score) AS performance_score
            FROM predictions p
            WHERE 1=1
        """
        params = {}

        if year:
            base_sql += " AND p.year = :year"
            params["year"] = int(year)
        if quarter:
            base_sql += " AND p.quarter = :quarter"
            params["quarter"] = quarter
        if business_size:
            base_sql += " AND p.business_size = :business_size"
            params["business_size"] = business_size.upper()

        base_sql += " GROUP BY p.barangay ORDER BY p.barangay LIMIT :limit OFFSET :offset"

        with engine.begin() as conn:
            result = conn.execute(text(base_sql), {**params, "limit": limit, "offset": offset})
            rows = [dict(row) for row in result.mappings()]
            total = conn.execute(text("SELECT COUNT(DISTINCT barangay) FROM predictions")).scalar()

        return jsonify({"rows": rows, "page": page, "limit": limit, "total": total}), 200
    except Exception as e:
        return _error(e)


# ------------------------------------------------------------------
# ROLE-BASED AUTHENTICATION & PERSONNEL MANAGEMENT
# ------------------------------------------------------------------
@app.route("/api/login", methods=["POST"])
def login():
    try:
        data = request.get_json(silent=True) or {}
        identifier = (data.get("username") or data.get("email") or "").strip()
        password = data.get("password") or ""
        requested_portal = (data.get("portal") or "").strip().lower()

        if not identifier or not password:
            return jsonify({"status": "error", "message": "Username and password are required."}), 400

        with engine.begin() as conn:
            cols = _get_users_table_columns(conn)
            if "email" in cols:
                query = text("""
                    SELECT * FROM users
                    WHERE LOWER(username) = LOWER(:identifier)
                       OR LOWER(COALESCE(email, '')) = LOWER(:identifier)
                    LIMIT 1
                """)
            else:
                query = text("""
                    SELECT * FROM users
                    WHERE LOWER(username) = LOWER(:identifier)
                    LIMIT 1
                """)
            result = conn.execute(query, {"identifier": identifier}).mappings().first()

        if not result or not check_password_hash(result["password_hash"], password):
            return jsonify({"status": "error", "message": "Invalid credentials."}), 401

        normalized_role = _normalize_role(result.get("role"))
        if requested_portal in ("head_of_office", "personnel") and normalized_role != requested_portal:
            portal_label = "Head of Office" if requested_portal == "head_of_office" else "Personnel"
            return jsonify({
                "status": "error",
                "message": f"This account is not registered under the {portal_label} portal.",
            }), 403

        allowed_pages = _parse_allowed_pages(result.get("allowed_pages"), normalized_role)
        full_name = result.get("full_name") or result.get("username")

        return jsonify({
            "status": "success",
            "role": normalized_role,
            "user": {
                "id": result.get("id"),
                "username": result.get("username"),
                "full_name": full_name,
                "email": result.get("email", ""),
                "role": normalized_role,
                "allowed_pages": allowed_pages,
            },
        }), 200
    except Exception as e:
        app.logger.exception("Login failed")
        return jsonify({"status": "error", "message": str(getattr(e, "orig", e)).strip()}), 500


@app.route("/api/users", methods=["GET"])
def list_users():
    try:
        with engine.begin() as conn:
            cols = _get_users_table_columns(conn)
            select_cols = ["id", "username", "role"]
            for optional_col in ("full_name", "email", "allowed_pages", "created_at"):
                if optional_col in cols:
                    select_cols.append(optional_col)

            result = conn.execute(text(f"SELECT {', '.join(select_cols)} FROM users ORDER BY id ASC"))
            users = []
            for row in result.mappings():
                item = dict(row)
                norm_role = _normalize_role(item.get("role"))
                item["role"] = norm_role
                item["full_name"] = item.get("full_name") or item.get("username")
                item["allowed_pages"] = _parse_allowed_pages(item.get("allowed_pages"), norm_role)
                users.append(item)

        return jsonify({"status": "success", "users": users}), 200
    except Exception as e:
        return _error(e)


@app.route("/api/users", methods=["POST"])
def create_personnel_user():
    try:
        data = request.get_json(silent=True) or {}
        full_name = (data.get("full_name") or data.get("name") or "").strip()
        email = (data.get("email") or "").strip()
        username = (data.get("username") or email).strip()
        password = data.get("password") or ""
        role = _normalize_role(data.get("role") or "personnel")
        pages = data.get("allowed_pages") or data.get("pages") or []

        if role not in ("head_of_office", "personnel"):
            return jsonify({"status": "error", "message": "Role must be head_of_office or personnel."}), 400

        if not username or not password:
            return jsonify({"status": "error", "message": "Username/email and password are required."}), 400

        if role == "personnel" and not pages:
            return jsonify({"status": "error", "message": "Select at least one allowed page."}), 400

        allowed_pages = _parse_allowed_pages(pages, role)
        password_hash = generate_password_hash(password)

        with engine.begin() as conn:
            cols = _get_users_table_columns(conn)
            existing = conn.execute(
                text("SELECT id FROM users WHERE LOWER(username) = LOWER(:username)"),
                {"username": username},
            ).first()
            if existing:
                return jsonify({"status": "error", "message": f"Account '{username}' already exists."}), 409

            insert_cols = ["username", "password_hash", "role"]
            insert_vals = {
                "username": username,
                "password_hash": password_hash,
                "role": role,
            }

            if "full_name" in cols:
                insert_cols.append("full_name")
                insert_vals["full_name"] = full_name or username
            if "email" in cols:
                insert_cols.append("email")
                insert_vals["email"] = email or None
            if "allowed_pages" in cols:
                insert_cols.append("allowed_pages")
                insert_vals["allowed_pages"] = json.dumps(allowed_pages)

            placeholders = ", ".join(f":{c}" for c in insert_cols)
            inserted = conn.execute(
                text(f"INSERT INTO users ({', '.join(insert_cols)}) VALUES ({placeholders}) RETURNING id"),
                insert_vals,
            ).scalar()

        return jsonify({
            "status": "success",
            "message": f"Personnel account '{username}' created successfully.",
            "user": {
                "id": inserted,
                "username": username,
                "full_name": full_name or username,
                "email": email,
                "role": role,
                "allowed_pages": allowed_pages,
            },
        }), 201
    except Exception as e:
        return _error(e)


@app.route("/api/users/<int:user_id>", methods=["DELETE"])
def delete_personnel_user(user_id):
    try:
        with engine.begin() as conn:
            target = conn.execute(
                text("SELECT id, username, role FROM users WHERE id = :id"),
                {"id": user_id},
            ).mappings().first()

            if not target:
                return jsonify({"status": "error", "message": "User not found."}), 404

            if _normalize_role(target.get("role")) == "head_of_office":
                return jsonify({
                    "status": "error",
                    "message": "Head of Office accounts cannot be deleted.",
                }), 403

            conn.execute(text("DELETE FROM users WHERE id = :id"), {"id": user_id})

        return jsonify({
            "status": "success",
            "message": f"Removed personnel account '{target['username']}'.",
        }), 200
    except Exception as e:
        return _error(e)


@app.route("/api/stats/count-by", methods=["POST"])
def get_count_by():
    try:
        payload = request.get_json(silent=True)
        if not payload:
            return jsonify({"message": "No data received"}), 400

        rows = payload.get("data", [])
        key = payload.get("key")

        counts = {}
        for item in rows:
            val = item.get(key) if item.get(key) else '—'
            counts[val] = counts.get(val, 0) + 1

        result = sorted([[k, v] for k, v in counts.items()], key=lambda x: x[1], reverse=True)

        return jsonify({"result": result}), 200
    except Exception as e:
        return _error(e)


@app.route("/api/stats/barangay-size", methods=["POST"])
def get_barangay_size():
    try:
        payload = request.get_json(silent=True)
        if not payload:
            return jsonify({"message": "No data received"}), 400

        rows = payload.get("data", [])

        counts = {}
        for row in rows:
            barangay = row.get('barangay') if row.get('barangay') else '—'
            size = row.get('business_size') if row.get('business_size') else '—'

            if barangay not in counts:
                counts[barangay] = {
                    'barangay': barangay,
                    'MICRO': 0,
                    'SMALL': 0,
                    'MEDIUM': 0,
                    'LARGE': 0,
                    'total': 0,
                }

            if size in ['MICRO', 'SMALL', 'MEDIUM', 'LARGE']:
                counts[barangay][size] += 1
            counts[barangay]['total'] += 1

        result = sorted(counts.values(), key=lambda x: x['barangay'])

        return jsonify({"result": result}), 200
    except Exception as e:
        return _error(e)


if __name__ == "__main__":
    app.run(host="0.0.0.0", debug=True, port=5000)