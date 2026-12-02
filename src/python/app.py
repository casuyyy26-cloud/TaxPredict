import sys
import os
import json
import pandas as pd
from dotenv import load_dotenv

# Add the root 'taxpredict' folder to Python's path
current_dir = os.path.dirname(os.path.abspath(__file__))
root_dir = os.path.abspath(os.path.join(current_dir, "../../"))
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
# DATABASE CONNECTION
# ------------------------------------------------------------------
LOCAL_HOSTS = ("127.0.0.1", "localhost", "::1")


def build_database_url():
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
    url = os.environ.get("DATABASE_URL")
    if url:
        return url
    raise RuntimeError(
        "DB_PASSWORD is missing. Create a file named .env in your taxpredict folder and add the line "
        "DB_PASSWORD=your-database-password"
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

VALID_ACCOUNT_ROLES = ("head_of_office", "personnel")


def _get_table_columns(conn, table_name):
    result = conn.execute(
        text("""
            SELECT column_name
            FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = :table_name
        """),
        {"table_name": table_name},
    )
    return {row[0] for row in result}


def _get_user_allowed_pages(conn, user_id):
    perm_cols = _get_table_columns(conn, "user_permissions")
    if not perm_cols or "user_id" not in perm_cols:
        return []

    page_col = next(
        (c for c in ("page", "page_name", "module", "permission", "allowed_page") if c in perm_cols),
        None,
    )
    if not page_col:
        return []

    rows = conn.execute(
        text(f"SELECT {page_col} FROM user_permissions WHERE user_id = :user_id"),
        {"user_id": user_id},
    ).fetchall()
    return [row[0] for row in rows if row[0]]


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


# ------------------------------------------------------------------
# AUTHENTICATION & PERSONNEL MANAGEMENT (Head of Office / Personnel)
# Note: Viewers do not have database accounts and access read-only directly.
# ------------------------------------------------------------------
@app.route("/api/login", methods=["POST"])
def login():
    try:
        data = request.get_json(silent=True) or {}
        identifier = (data.get("username") or data.get("email") or "").strip()
        password = data.get("password") or ""
        expected_role = (data.get("role") or "").strip().lower()

        if not identifier or not password:
            return jsonify({"status": "error", "message": "Username/email and password are required."}), 400

        with engine.begin() as conn:
            user_cols = _get_table_columns(conn, "users")
            select_cols = ["id", "username", "password_hash", "role"]
            if "full_name" in user_cols:
                select_cols.append("full_name")
            if "email" in user_cols:
                select_cols.append("email")

            where_clause = "LOWER(username) = LOWER(:identifier)"
            if "email" in user_cols:
                where_clause = "(LOWER(username) = LOWER(:identifier) OR LOWER(email) = LOWER(:identifier))"

            user_row = conn.execute(
                text(f"SELECT {', '.join(select_cols)} FROM users WHERE {where_clause} LIMIT 1"),
                {"identifier": identifier},
            ).mappings().first()

            if not user_row:
                return jsonify({"status": "error", "message": "Invalid credentials."}), 401

            stored_hash = user_row["password_hash"] or ""
            is_hashed = stored_hash.startswith(("pbkdf2:", "scrypt:", "$2"))
            password_valid = (
                check_password_hash(stored_hash, password)
                if is_hashed
                else (stored_hash == password)
            )

            if not password_valid:
                return jsonify({"status": "error", "message": "Invalid credentials."}), 401

            role = (user_row["role"] or "").strip().lower()
            if role not in VALID_ACCOUNT_ROLES:
                return jsonify({
                    "status": "error",
                    "message": "This account role is no longer active. Viewers can enter directly without an account.",
                }), 403

            if expected_role in VALID_ACCOUNT_ROLES and role != expected_role:
                role_label = "Head of Office" if role == "head_of_office" else "Personnel"
                return jsonify({
                    "status": "error",
                    "message": f"Account belongs to {role_label}. Please switch to the {role_label} tab.",
                }), 403

            allowed_pages = _get_user_allowed_pages(conn, user_row["id"])

        display_name = (
            user_row.get("full_name")
            or user_row.get("username")
            or ("Head of Office" if role == "head_of_office" else "BPLO Personnel")
        )

        return jsonify({
            "status": "success",
            "id": user_row["id"],
            "role": role,
            "user": user_row["username"],
            "full_name": display_name,
            "email": user_row.get("email", ""),
            "allowed_pages": allowed_pages,
        }), 200
    except Exception as e:
        app.logger.exception("Login failed")
        return jsonify({"status": "error", "message": str(getattr(e, "orig", e)).strip()}), 500


@app.route("/api/users", methods=["GET"])
def list_users():
    try:
        with engine.begin() as conn:
            user_cols = _get_table_columns(conn, "users")
            select_cols = ["id", "username", "role"]
            if "full_name" in user_cols:
                select_cols.append("full_name")
            if "email" in user_cols:
                select_cols.append("email")

            rows = conn.execute(
                text(f"SELECT {', '.join(select_cols)} FROM users WHERE role IN ('head_of_office', 'personnel') ORDER BY id DESC")
            ).mappings().all()

            users = []
            for r in rows:
                item = dict(r)
                item["allowed_pages"] = _get_user_allowed_pages(conn, r["id"])
                users.append(item)

        return jsonify({"status": "success", "users": users}), 200
    except Exception as e:
        return _error(e)


@app.route("/api/users", methods=["POST"])
def create_personnel_user():
    """Creates a new Personnel account (triggered by Head of Office)."""
    try:
        data = request.get_json(silent=True) or {}
        full_name = (data.get("full_name") or data.get("name") or "").strip()
        email = (data.get("email") or "").strip()
        username = (data.get("username") or email).strip()
        password = data.get("password") or ""
        pages = data.get("pages") or []

        if not full_name or not username or not password:
            return jsonify({"status": "error", "message": "Full name, email/username, and password are required."}), 400

        if not isinstance(pages, list) or len(pages) == 0:
            return jsonify({"status": "error", "message": "Please select at least one allowed page."}), 400

        password_hash = generate_password_hash(password)

        with engine.begin() as conn:
            user_cols = _get_table_columns(conn, "users")

            # Prevent duplicate username/email
            dup_checks = ["LOWER(username) = LOWER(:username)"]
            params = {"username": username}
            if "email" in user_cols and email:
                dup_checks.append("LOWER(email) = LOWER(:email)")
                params["email"] = email

            existing = conn.execute(
                text(f"SELECT id FROM users WHERE {' OR '.join(dup_checks)} LIMIT 1"),
                params,
            ).first()
            if existing:
                return jsonify({"status": "error", "message": "An account with that email or username already exists."}), 409

            insert_cols = ["username", "password_hash", "role"]
            insert_vals = {
                "username": username,
                "password_hash": password_hash,
                "role": "personnel",
            }
            if "full_name" in user_cols:
                insert_cols.append("full_name")
                insert_vals["full_name"] = full_name
            if "email" in user_cols and email:
                insert_cols.append("email")
                insert_vals["email"] = email

            col_sql = ", ".join(insert_cols)
            val_sql = ", ".join(f":{c}" for c in insert_cols)

            created_user = conn.execute(
                text(f"INSERT INTO users ({col_sql}) VALUES ({val_sql}) RETURNING id, username, role"),
                insert_vals,
            ).mappings().first()

            # Insert page permissions if user_permissions table exists
            perm_cols = _get_table_columns(conn, "user_permissions")
            if perm_cols and "user_id" in perm_cols:
                page_col = next(
                    (c for c in ("page", "page_name", "module", "permission", "allowed_page") if c in perm_cols),
                    None,
                )
                if page_col:
                    for page in pages:
                        conn.execute(
                            text(f"INSERT INTO user_permissions (user_id, {page_col}) VALUES (:user_id, :page)"),
                            {"user_id": created_user["id"], "page": page},
                        )

        return jsonify({
            "status": "success",
            "message": f"Personnel account '{full_name}' created successfully.",
            "user": {
                "id": created_user["id"],
                "username": created_user["username"],
                "full_name": full_name,
                "email": email,
                "role": "personnel",
                "allowed_pages": pages,
            },
        }), 201
    except Exception as e:
        return _error(e)


# ------------------------------------------------------------------
# BUSINESSES & PREDICTIONS ENDPOINTS
# ------------------------------------------------------------------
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

        where_sql = "WHERE 1=1"
        params = {}

        if year:
            where_sql += " AND p.year = :year"
            params["year"] = int(year)
        if quarter:
            where_sql += " AND p.quarter = :quarter"
            params["quarter"] = quarter
        if business_size:
            where_sql += " AND p.business_size = :business_size"
            params["business_size"] = business_size.upper()

        base_sql = f"""
            SELECT
                p.barangay,
                COUNT(DISTINCT p.business_id) AS businesses,
                SUM(p.actual_tax_gap) / 1000000.0 AS actual_tax_gap,
                SUM(p.actual_collected) / 1000000.0 AS actual_collected,
                SUM(p.forecasted_revenue) / 1000000.0 AS forecasted_revenue,
                AVG(p.performance_score) AS performance_score
            FROM predictions p
            {where_sql}
            GROUP BY p.barangay
            ORDER BY p.barangay
            LIMIT :limit OFFSET :offset
        """

        count_sql = f"SELECT COUNT(DISTINCT p.barangay) FROM predictions p {where_sql}"

        with engine.begin() as conn:
            result = conn.execute(text(base_sql), {**params, "limit": limit, "offset": offset})
            rows = [dict(row) for row in result.mappings()]
            total = conn.execute(text(count_sql), params).scalar()

        return jsonify({"rows": rows, "page": page, "limit": limit, "total": total}), 200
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
            val = item.get(key) if item.get(key) else "—"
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
            barangay = row.get("barangay") if row.get("barangay") else "—"
            size = row.get("business_size") if row.get("business_size") else "—"

            if barangay not in counts:
                counts[barangay] = {
                    "barangay": barangay,
                    "MICRO": 0,
                    "SMALL": 0,
                    "MEDIUM": 0,
                    "LARGE": 0,
                    "total": 0,
                }

            if size in ["MICRO", "SMALL", "MEDIUM", "LARGE"]:
                counts[barangay][size] += 1
            counts[barangay]["total"] += 1

        result = sorted(counts.values(), key=lambda x: x["barangay"])

        return jsonify({"result": result}), 200
    except Exception as e:
        return _error(e)


if __name__ == "__main__":
    app.run(host="0.0.0.0", debug=True, port=5000)