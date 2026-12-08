import sys
import os
import ssl
import json
import math
import time
from contextlib import contextmanager
from dotenv import load_dotenv

# Fix for ModuleNotFoundError: Add the root 'taxpredict' folder to Python's path
current_dir = os.path.dirname(os.path.abspath(__file__))
root_dir = os.path.abspath(os.path.join(current_dir, '../../'))
if root_dir not in sys.path:
    sys.path.insert(0, root_dir)

# Load the .env file from the root folder
load_dotenv(os.path.join(root_dir, ".env"))

import hashlib
import secrets
from functools import wraps

from flask import Flask, request, jsonify, g
from flask_cors import CORS
from itsdangerous import URLSafeTimedSerializer, BadSignature, SignatureExpired
from sqlalchemy import create_engine, text
from sqlalchemy import event, exc as sa_exc
from sqlalchemy.engine import URL, make_url
from werkzeug.security import check_password_hash, generate_password_hash

# pandas, numpy and the model code load on first use (uploads, statistics,
# predictions), so the API starts faster and plain requests never wait for them.


app = Flask(__name__)


# ------------------------------------------------------------------
# CORS: only the origins listed here may call the API from a browser.
# On Vercel the frontend and API share one origin, so no entry is needed
# for it. Add extra origins as a comma-separated CORS_ORIGINS env var.
# ------------------------------------------------------------------
_DEFAULT_CORS_ORIGINS = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "https://tax-predict.vercel.app",
]
_extra_origins = [o.strip() for o in os.environ.get("CORS_ORIGINS", "").split(",") if o.strip()]
CORS(app, resources={r"/api/*": {"origins": _DEFAULT_CORS_ORIGINS + _extra_origins}})


# ------------------------------------------------------------------
# AUTH TOKENS
# Login returns a signed token. Every protected endpoint checks it, so a
# caller can no longer just claim a role. SECRET_KEY must be set in .env
# locally and in the Vercel project's Environment Variables.
# ------------------------------------------------------------------
TOKEN_MAX_AGE_SECONDS = 12 * 60 * 60  # 12 hours

_secret_key = os.environ.get("SECRET_KEY")
if not _secret_key:
    if os.environ.get("VERCEL"):
        # Serverless instances would each invent their own key and reject
        # each other's tokens, so refuse to start instead of failing randomly.
        raise RuntimeError("SECRET_KEY environment variable is not set. Add it in Vercel → Settings → Environment Variables.")
    _secret_key = secrets.token_hex(32)
    print(">>> Warning: SECRET_KEY not set; using a temporary key. Logins will reset when the server restarts.")

_token_serializer = URLSafeTimedSerializer(_secret_key, salt="taxpredict-auth-v1")

ROLE_RANK = {"viewer": 0, "personnel": 1, "head_of_office": 2}


def _password_fingerprint(password_hash):
    """Short digest of the stored password hash. Tokens carry it, so changing
    or resetting a password ends every session issued before the change."""
    return hashlib.sha256((password_hash or "").encode("utf-8")).hexdigest()[:16]


def issue_token(user_id, role, allowed_pages, password_hash=None):
    payload = {"uid": user_id, "role": role, "pages": list(allowed_pages or [])}
    if role != "viewer":
        payload["pwv"] = _password_fingerprint(password_hash)
    return _token_serializer.dumps(payload)


def _read_token():
    header = request.headers.get("Authorization", "")
    if not header.startswith("Bearer "):
        return None, "Please sign in to continue."
    try:
        data = _token_serializer.loads(header[7:].strip(), max_age=TOKEN_MAX_AGE_SECONDS)
    except SignatureExpired:
        return None, "Your session has expired. Please sign in again."
    except BadSignature:
        return None, "Invalid session. Please sign in again."
    if not isinstance(data, dict) or data.get("role") not in ROLE_RANK:
        return None, "Invalid session. Please sign in again."
    return data, None


# Account checks are remembered for a few seconds, so a page that makes
# several requests at once checks the account once. Changes made on this
# instance clear it immediately; other instances pick them up within
# SESSION_CHECK_SECONDS.
SESSION_CHECK_SECONDS = 20
_session_checks = {}


def forget_session_checks():
    _session_checks.clear()


def _load_session_account(auth):
    key = (auth.get("uid"), auth.get("role"), auth.get("pwv"))
    hit = _session_checks.get(key)
    if hit and hit[0] > time.monotonic():
        return hit[1], None
    current, err = _check_session_account(auth)
    if current is not None:
        if len(_session_checks) > 500:
            _session_checks.clear()
        _session_checks[key] = (time.monotonic() + SESSION_CHECK_SECONDS, current)
    return current, err


def _check_session_account(auth):
    """Return ({"pages": [...]}, None) if the token's account still exists with
    the same role and password, else (None, message)."""
    ended = "Your session has ended because your account changed. Please sign in again."
    with read_conn() as conn:
        pk = _get_users_schema(conn)["pk"]
        user = conn.execute(
            text(f"SELECT role, password_hash FROM users WHERE {pk} = :uid"),
            {"uid": auth.get("uid")},
        ).mappings().first()
        if not user:
            return None, ended
        if normalize_role(user["role"]) != auth["role"]:
            return None, ended
        if auth.get("pwv") != _password_fingerprint(user["password_hash"]):
            return None, ended
        pages = _get_user_permissions(conn, auth.get("uid"), auth["role"])
    return {"pages": pages}, None


def require_role(min_role, page=None):
    """Allow the request only with a valid token whose role is at least
    `min_role`. If `page` is given, Personnel must also have that page in
    their allowed pages (Head of Office always passes)."""
    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            if request.method == "OPTIONS":
                return fn(*args, **kwargs)
            auth, err = _read_token()
            if err:
                return jsonify({"status": "error", "message": err, "code": "auth_required"}), 401
            role = auth["role"]
            allowed = ROLE_RANK[role] >= ROLE_RANK[min_role]
            if allowed and role != "viewer":
                # Re-check the account on every request, so a deleted account,
                # a role change or a password change/reset ends old sessions,
                # and page permission changes apply straight away.
                try:
                    current, err = _load_session_account(auth)
                except Exception as e:
                    return _error(e)
                if err:
                    return jsonify({"status": "error", "message": err, "code": "auth_required"}), 401
                if page and role != "head_of_office":
                    allowed = page in current["pages"]
            if not allowed:
                return jsonify({"status": "error", "message": "You do not have permission to do this.", "code": "forbidden"}), 403
            g.auth = auth
            return fn(*args, **kwargs)
        return wrapper
    return decorator


# ------------------------------------------------------------------
# DATABASE CONNECTION (VERCEL + SUPABASE POOLER + DRIVER FALLBACK)
# ------------------------------------------------------------------
LOCAL_HOSTS = ("127.0.0.1", "localhost", "::1")
_engine = None
_users_schema = None
_seeded = False


def build_database_url():
    url = os.environ.get("DATABASE_URL")
    if url:
        url = url.strip()
        if url.startswith("postgres://"):
            url = url.replace("postgres://", "postgresql+psycopg2://", 1)
        elif url.startswith("postgresql://") and "+psycopg2" not in url and "+pg8000" not in url:
            url = url.replace("postgresql://", "postgresql+psycopg2://", 1)

        try:
            return make_url(url)
        except Exception:
            if "://" in url and "@" in url:
                _, rest = url.split("://", 1)
                auth_part, host_part = rest.rsplit("@", 1)
                username, raw_password = auth_part.split(":", 1) if ":" in auth_part else (auth_part, "")
                host_port, database = host_part.split("/", 1) if "/" in host_part else (host_part, "postgres")
                host, port_str = host_port.rsplit(":", 1) if ":" in host_port else (host_port, "5432")
                return URL.create(
                    "postgresql+psycopg2",
                    username=username,
                    password=raw_password,
                    host=host,
                    port=int(port_str),
                    database=database or "postgres",
                )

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
        "DATABASE_URL or DB_PASSWORD is missing. Add DATABASE_URL in Vercel Environment Variables or .env."
    )


# Connections are kept open and reused while this server instance is warm:
# opening one to the Supabase pooler costs about 0.75 s, reusing one costs
# nothing. Kept small because every warm Vercel instance holds its own.
POOL_OPTIONS = {"pool_size": 2, "max_overflow": 4, "pool_recycle": 280, "pool_timeout": 15}
IDLE_CHECK_SECONDS = 30


def _watch_idle_connections(eng):
    """Before reusing a connection that sat idle (e.g. while Vercel froze this
    instance), check it still works; a dead one is replaced transparently.
    Recently used connections skip the check, so most requests pay nothing."""
    @event.listens_for(eng, "checkin")
    def _mark_used(dbapi_conn, record):
        record.info["last_used"] = time.monotonic()

    @event.listens_for(eng, "checkout")
    def _check_idle(dbapi_conn, record, proxy):
        if time.monotonic() - record.info.get("last_used", 0) < IDLE_CHECK_SECONDS:
            return
        try:
            cur = dbapi_conn.cursor()
            cur.execute("SELECT 1")
            cur.close()
            dbapi_conn.rollback()
        except Exception:
            raise sa_exc.DisconnectionError()


@contextmanager
def read_conn():
    """A connection without BEGIN/COMMIT, for reads and single-statement
    writes: each one saves two round trips to the database."""
    with get_engine().connect() as conn:
        yield conn.execution_options(isolation_level="AUTOCOMMIT")


def get_engine():
    global _engine
    if _engine is not None:
        return _engine

    db_url = build_database_url()
    is_local = db_url.host in LOCAL_HOSTS

    try:
        eng = create_engine(
            db_url,
            echo=os.environ.get("SQL_ECHO") == "1",
            connect_args={
                "sslmode": "prefer" if is_local else "require",
                "connect_timeout": 10,
            },
            **POOL_OPTIONS,
        )
        _watch_idle_connections(eng)
        _engine = eng
        print(f"Database (psycopg2): {db_url.host}:{db_url.port}/{db_url.database} as {db_url.username}")
        return _engine
    except Exception as primary_err:
        print(f">>> Warning: psycopg2 driver failed ({primary_err}), falling back to pg8000...")
        pg8000_url = db_url.set(drivername="postgresql+pg8000")
        connect_args = {}
        if not is_local:
            ssl_ctx = ssl.create_default_context()
            ssl_ctx.check_hostname = False
            ssl_ctx.verify_mode = ssl.CERT_NONE
            connect_args["ssl_context"] = ssl_ctx

        _engine = create_engine(
            pg8000_url,
            echo=os.environ.get("SQL_ECHO") == "1",
            connect_args=connect_args,
            **POOL_OPTIONS,
        )
        _watch_idle_connections(_engine)
        print(f"Database (pg8000): {pg8000_url.host}:{pg8000_url.port}/{pg8000_url.database} as {pg8000_url.username}")
        return _engine


# ------------------------------------------------------------------
# ROLE & PERMISSION DEFAULTS (HEAD OF OFFICE, PERSONNEL, VIEWER)
# ------------------------------------------------------------------
# Modules that are built but switched off stay hidden: their pages are not
# granted and their endpoints answer 404. Set FEATURE_FIELD_INSPECTIONS=1 to
# turn field inspections back on (and fieldInspections in src/config/features.js).
FEATURE_FIELD_INSPECTIONS = os.environ.get("FEATURE_FIELD_INSPECTIONS") == "1"
DISABLED_PAGES = set() if FEATURE_FIELD_INSPECTIONS else {"inspections"}

DEFAULT_ROLE_PERMISSIONS = {
    "head_of_office": ["analytics", "districts", "ingestion", "heatmap", "reports", "inspections", "lookup", "personnel", "activity", "accounts", "about"],
    "personnel": ["analytics", "districts", "ingestion", "heatmap", "reports", "inspections", "lookup", "about"],
    "viewer": ["analytics", "heatmap", "about"],
}
DEFAULT_ROLE_PERMISSIONS = {
    role: [p for p in pages if p not in DISABLED_PAGES] for role, pages in DEFAULT_ROLE_PERMISSIONS.items()
}


def normalize_role(role_str):
    if not role_str:
        return "viewer"
    r = str(role_str).strip().lower()
    if r in ("head_of_office", "head of office", "admin", "administrator"):
        return "head_of_office"
    if r in ("personnel", "bplo_officer", "bplo officer", "lgu_officer", "lgu officer", "officer", "bplo"):
        return "personnel"
    return "viewer"


def _is_missing(val):
    """None, NaN, or (when pandas is already loaded) pandas' missing markers."""
    if val is None:
        return True
    if isinstance(val, float):
        return math.isnan(val)
    pd = sys.modules.get("pandas")
    if pd is not None:
        try:
            return bool(pd.isna(val))
        except (TypeError, ValueError):
            return False
    return False


def normalize_business_status_value(val):
    """Maps legacy FULL/PARTIAL/DELINQUENT and raw Status strings to RENEW or NEW."""
    if _is_missing(val):
        return "RENEW"
    s = str(val).strip().upper()
    if "RENEW" in s or s in ("FULL", "PARTIAL"):
        return "RENEW"
    if "NEW" in s or s == "DELINQUENT":
        return "NEW"
    return "RENEW"


def _extract_permissions(data):
    """Extracts the exact list of allowed module IDs submitted by the frontend."""
    for key in ("allowed_pages", "permissions", "allowed_modules", "allowed_views", "modules", "page_names", "pages"):
        if key in data and isinstance(data[key], list):
            return [str(p).strip() for p in data[key] if str(p).strip()]
    return None


def _get_users_schema(conn):
    """Detects primary key (user_id vs id), available columns, and nullability."""
    global _users_schema
    if _users_schema is not None:
        return _users_schema

    rows = conn.execute(
        text("SELECT column_name, is_nullable FROM information_schema.columns WHERE table_name = 'users'")
    ).mappings().all()

    cols = {r["column_name"]: (r["is_nullable"] == "YES") for r in rows}
    pk_col = "user_id" if "user_id" in cols else "id"
    _users_schema = {"pk": pk_col, "cols": set(cols.keys()), "nullable": cols}
    return _users_schema


def _get_user_permissions(conn, user_id, role):
    try:
        rows = conn.execute(
            text("SELECT page_name FROM user_permissions WHERE user_id = :uid ORDER BY page_name"),
            {"uid": user_id},
        ).scalars().all()
        if rows:
            return [p for p in rows if p not in DISABLED_PAGES]
    except Exception:
        pass
    return DEFAULT_ROLE_PERMISSIONS.get(normalize_role(role), DEFAULT_ROLE_PERMISSIONS["viewer"])


def _set_user_permissions(conn, user_id, page_names):
    forget_session_checks()
    clean_pages = sorted(set(str(p).strip() for p in (page_names or []) if str(p).strip()) - DISABLED_PAGES)
    try:
        conn.execute(text("DELETE FROM user_permissions WHERE user_id = :uid"), {"uid": user_id})
        for page in clean_pages:
            conn.execute(
                text("INSERT INTO user_permissions (user_id, page_name) VALUES (:uid, :page)"),
                {"uid": user_id, "page": page},
            )
    except Exception as e:
        print(f">>> Warning: Could not update user_permissions: {e}")
    return clean_pages


def seed_default_accounts():
    """Seeds default Head of Office and Personnel accounts if the users table is empty."""
    global _seeded
    if _seeded:
        return
    try:
        with get_engine().begin() as conn:
            schema = _get_users_schema(conn)
            pk = schema["pk"]
            cols = schema["cols"]
            if not cols:
                _seeded = True
                return

            count = conn.execute(text("SELECT COUNT(*) FROM users")).scalar()
            if count == 0 and {"email", "password_hash", "role"}.issubset(cols):
                # Passwords come from env vars, never from the code. If one is
                # not set, that account is simply not created.
                admin_pw = os.environ.get("SEED_ADMIN_PASSWORD")
                officer_pw = os.environ.get("SEED_OFFICER_PASSWORD")
                if not admin_pw:
                    print(">>> Users table is empty. Set SEED_ADMIN_PASSWORD to create the first Head of Office account.")
                else:
                    print(">>> Seeding default Head of Office account...")
                    admin_id = conn.execute(
                        text(f"""
                            INSERT INTO users (
                                role, full_name, email, password_hash, address,
                                postal_code, barangay, employee_id, position
                            ) VALUES (
                                'head_of_office', 'Head of Office', 'admin@cabuyao.gov.ph', :pw,
                                'Cabuyao City Hall', '4025', 'Poblacion Uno', 'ADM-2026-001', 'Head of Office'
                            ) RETURNING {pk}
                        """),
                        {"pw": generate_password_hash(admin_pw)},
                    ).scalar()
                    _set_user_permissions(conn, admin_id, DEFAULT_ROLE_PERMISSIONS["head_of_office"])

                    if officer_pw:
                        officer_id = conn.execute(
                            text(f"""
                                INSERT INTO users (
                                    role, full_name, email, password_hash, address,
                                    postal_code, barangay, employee_id, position
                                ) VALUES (
                                    'personnel', 'Juan Dela Cruz', 'officer@cabuyao.gov.ph', :pw,
                                    'Cabuyao City Hall', '4025', 'Sala', 'BPLO-2024-001', 'BPLO Assessment Personnel'
                                ) RETURNING {pk}
                            """),
                            {"pw": generate_password_hash(officer_pw)},
                        ).scalar()
                        _set_user_permissions(conn, officer_id, DEFAULT_ROLE_PERMISSIONS["personnel"])
                    print(">>> Seed complete.")
        _seeded = True
    except Exception as e:
        print(f">>> Warning: Could not auto-seed users table: {e}")


@app.before_request
def ensure_seeded():
    if request.path != "/api/health" and not _seeded:
        seed_default_accounts()


REQUIRED_FIELDS = [
    "business_id", "business_size", "business_category", "barangay",
    "year", "quarter", "official_tax_due", "tax_paid", "compliance_status",
]


@app.route("/api/health", methods=["GET"])
def health():
    try:
        with get_engine().connect() as conn:
            conn.execute(text("SELECT 1"))
        return jsonify({"status": "ok", "database": "connected"}), 200
    except Exception as e:
        app.logger.exception("Database connection failed")
        reason = str(getattr(e, "orig", e)).strip()
        return jsonify({"status": "error", "database": "unreachable", "message": reason}), 503


def _paginated_query(base_select, page, limit, count_sql, params=None):
    with read_conn() as conn:
        if limit is not None:
            offset = (page - 1) * limit
            result = conn.execute(
                text(f"{base_select} LIMIT :limit OFFSET :offset"),
                {**(params or {}), "limit": limit, "offset": offset},
            )
        else:
            result = conn.execute(text(base_select), params or {})
        rows = [dict(row) for row in result.mappings()]
        # The total is only unknown when this page came back full.
        if limit is None or (page == 1 and len(rows) < limit):
            total = len(rows)
        else:
            total = conn.execute(text(count_sql), params or {}).scalar()
    return rows, total


def _error(e, status=500):
    app.logger.exception("Request failed")
    return jsonify({"message": str(getattr(e, "orig", e)).strip()}), status


# ------------------------------------------------------------------
# AUTHENTICATION & ACCOUNT MANAGEMENT (HEAD OF OFFICE, PERSONNEL, VIEWER)
# ------------------------------------------------------------------
# ------------------------------------------------------------------
# FAILED SIGN-IN LIMIT
# Counted in the database, because Vercel runs several server instances
# that don't share memory. Keyed on account + client address, so someone
# guessing from one address can't lock the real owner out everywhere.
# ------------------------------------------------------------------
MAX_FAILED_LOGINS = 5
LOGIN_LOCKOUT_MINUTES = 15
_login_attempts_ready = False


def _client_ip():
    # Vercel sets these headers itself; locally there is no proxy.
    forwarded = request.headers.get("X-Forwarded-For", "")
    return (
        request.headers.get("X-Real-IP")
        or (forwarded.split(",")[0].strip() if forwarded else "")
        or request.remote_addr
        or "unknown"
    )


def _login_attempt_key(identifier):
    return f"{identifier.strip().lower()}|{_client_ip()}"


def _ensure_login_attempts_table(conn):
    global _login_attempts_ready
    if _login_attempts_ready:
        return
    conn.execute(text("""
        CREATE TABLE IF NOT EXISTS login_attempts (
            id BIGSERIAL PRIMARY KEY,
            attempt_key TEXT NOT NULL,
            attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    """))
    conn.execute(text(
        "CREATE INDEX IF NOT EXISTS login_attempts_key_time ON login_attempts (attempt_key, attempted_at)"
    ))
    _login_attempts_ready = True


def _recent_failed_logins(conn, key):
    _ensure_login_attempts_table(conn)
    return conn.execute(
        text(f"""
            SELECT COUNT(*) FROM login_attempts
            WHERE attempt_key = :key
              AND attempted_at > NOW() - INTERVAL '{LOGIN_LOCKOUT_MINUTES} minutes'
        """),
        {"key": key},
    ).scalar() or 0


def _record_failed_login(key):
    # Separate transaction, so the record is kept even though the login fails.
    with get_engine().begin() as conn:
        _ensure_login_attempts_table(conn)
        conn.execute(text("INSERT INTO login_attempts (attempt_key) VALUES (:key)"), {"key": key})
        conn.execute(text("DELETE FROM login_attempts WHERE attempted_at < NOW() - INTERVAL '1 day'"))


# ------------------------------------------------------------------
# ACTIVITY LOG: who did what and when, for the Head of Office.
# Writing an entry never blocks or fails the action itself.
# ------------------------------------------------------------------
_activity_log_ready = False


def _ensure_activity_log_table(conn):
    global _activity_log_ready
    if _activity_log_ready:
        return
    conn.execute(text("""
        CREATE TABLE IF NOT EXISTS activity_log (
            id BIGSERIAL PRIMARY KEY,
            occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            user_id BIGINT,
            actor TEXT,
            role TEXT,
            action TEXT NOT NULL,
            details TEXT
        )
    """))
    conn.execute(text("CREATE INDEX IF NOT EXISTS activity_log_time ON activity_log (occurred_at DESC)"))
    conn.execute(text("CREATE INDEX IF NOT EXISTS activity_log_action ON activity_log (action, occurred_at DESC)"))
    _activity_log_ready = True


def _actor_name(conn, user_id):
    if not user_id:
        return None
    pk = _get_users_schema(conn)["pk"]
    row = conn.execute(
        text(f"SELECT * FROM users WHERE {pk} = :uid"), {"uid": user_id}
    ).mappings().first()
    if not row:
        return None
    return row.get("full_name") or row.get("username") or row.get("employee_id") or row.get("email")


def log_activity(action, details="", user_id=None, actor=None, role=None):
    """Record an action. Uses the signed-in account unless one is given."""
    try:
        auth = getattr(g, "auth", None) or {}
        user_id = user_id if user_id is not None else auth.get("uid")
        role = role or auth.get("role")
        with read_conn() as conn:
            _ensure_activity_log_table(conn)
            actor = actor or _actor_name(conn, user_id) or "Unknown"
            conn.execute(
                text("""
                    INSERT INTO activity_log (user_id, actor, role, action, details)
                    VALUES (:uid, :actor, :role, :action, :details)
                """),
                {"uid": user_id or None, "actor": actor, "role": role,
                 "action": action, "details": (details or "")[:500]},
            )
    except Exception as e:
        app.logger.warning(f"Could not write activity log: {e}")


@app.route("/api/activity", methods=["GET"])
@require_role("head_of_office")
def get_activity():
    try:
        limit = max(1, min(int(request.args.get("limit", 200)), 1000))
        action = (request.args.get("action") or "").strip()
        sql = "SELECT id, occurred_at, actor, role, action, details FROM activity_log"
        params = {"limit": limit}
        if action:
            sql += " WHERE action = :action"
            params["action"] = action
        sql += " ORDER BY occurred_at DESC LIMIT :limit"
        with get_engine().begin() as conn:
            _ensure_activity_log_table(conn)
            rows = conn.execute(text(sql), params).mappings().all()
        return jsonify({
            "status": "success",
            "entries": [
                {**dict(r), "occurred_at": r["occurred_at"].isoformat() if r["occurred_at"] else None}
                for r in rows
            ],
        }), 200
    except Exception as e:
        return _error(e)


@app.route("/api/data-status", methods=["GET"])
@require_role("viewer")
def get_data_status():
    """When predictions were last generated and data last uploaded."""
    try:
        with read_conn() as conn:
            _ensure_activity_log_table(conn)
            rows = conn.execute(text("""
                SELECT action, MAX(occurred_at) AS last_at FROM activity_log
                WHERE action IN ('Generated predictions', 'Uploaded data')
                GROUP BY action
            """)).mappings().all()
        last = {r["action"]: r["last_at"].isoformat() if r["last_at"] else None for r in rows}
        return jsonify({
            "status": "success",
            "predictions_updated_at": last.get("Generated predictions"),
            "data_uploaded_at": last.get("Uploaded data"),
        }), 200
    except Exception as e:
        return _error(e)


@app.route("/api/login", methods=["POST"])
def login():
    try:
        data = request.get_json(silent=True) or {}
        identifier = (
            data.get("identifier")
            or data.get("username")
            or data.get("email")
            or data.get("employee_id")
            or ""
        ).strip()
        password = data.get("password") or ""

        # Accept either 'portal' (sent by LoginPage/AppContext) or 'role'
        raw_requested_role = data.get("portal") or data.get("role")
        requested_role = normalize_role(raw_requested_role) if raw_requested_role else None

        # Passwordless direct read-only access for Viewers
        if requested_role == "viewer" and not identifier and not password:
            viewer_perms = DEFAULT_ROLE_PERMISSIONS["viewer"]
            viewer_user = {
                "id": 0,
                "user_id": 0,
                "role": "viewer",
                "username": "viewer",
                "full_name": "Public Viewer",
                "fullName": "Public Viewer",
                "email": "",
                "employee_id": "VIEWER",
                "position": "Public / Read-Only Viewer",
                "barangay": "All",
                "allowed_pages": viewer_perms,
                "permissions": viewer_perms,
            }
            return jsonify({
                "status": "success",
                "role": "viewer",
                "allowed_pages": viewer_perms,
                "permissions": viewer_perms,
                "user": viewer_user,
                "token": issue_token(0, "viewer", viewer_perms),
                "expires_in": TOKEN_MAX_AGE_SECONDS,
            }), 200

        if not identifier or not password:
            return jsonify({
                "status": "error",
                "message": "Please enter your Username / Employee ID / Email and password.",
            }), 400

        attempt_key = _login_attempt_key(identifier)
        with get_engine().begin() as conn:
            locked = _recent_failed_logins(conn, attempt_key) >= MAX_FAILED_LOGINS
        if locked:
            log_activity("Sign-in blocked", f"Too many failed attempts for '{identifier}' from {_client_ip()}",
                         actor=identifier, role=requested_role)
            return jsonify({
                "status": "error",
                "message": f"Too many failed sign-in attempts. Please wait {LOGIN_LOCKOUT_MINUTES} minutes and try again.",
            }), 429

        with get_engine().begin() as conn:
            schema = _get_users_schema(conn)
            pk = schema["pk"]
            cols = schema["cols"]

            match_clauses = []
            if "username" in cols:
                match_clauses.append("LOWER(username) = LOWER(:ident)")
            if "employee_id" in cols:
                match_clauses.append("LOWER(employee_id) = LOWER(:ident)")
            if "email" in cols:
                match_clauses.append("LOWER(email) = LOWER(:ident)")

            user = conn.execute(
                text(f"SELECT * FROM users WHERE {' OR '.join(match_clauses)} LIMIT 1"),
                {"ident": identifier},
            ).mappings().first()

            if not user or not check_password_hash(user["password_hash"], password):
                failed = True
            else:
                failed = False
                conn.execute(text("DELETE FROM login_attempts WHERE attempt_key = :key"), {"key": attempt_key})

        if failed:
            _record_failed_login(attempt_key)
            log_activity("Failed sign-in", f"Wrong username or password for '{identifier}' from {_client_ip()}",
                         actor=identifier, role=requested_role)
            return jsonify({"status": "error", "message": "Invalid credentials."}), 401

        with get_engine().begin() as conn:
            actual_role = normalize_role(user.get("role"))
            if actual_role == "viewer":
                return jsonify({
                    "status": "error",
                    "message": "Viewer accounts are deprecated. Select Viewer on sign-in for direct read-only access.",
                }), 403

            if requested_role and requested_role != actual_role:
                role_labels = {
                    "head_of_office": "Head of Office",
                    "personnel": "Personnel",
                    "viewer": "Viewer",
                }
                actual_label = role_labels.get(actual_role, actual_role)
                selected_label = role_labels.get(requested_role, requested_role)
                return jsonify({
                    "status": "error",
                    "message": f"Access denied: This account is registered under {actual_label}, not {selected_label}. Please switch to the {actual_label} tab to sign in.",
                }), 403

            uid = user[pk]
            permissions = _get_user_permissions(conn, uid, actual_role)

        resolved_username = user.get("username") or user.get("employee_id") or user.get("email") or identifier
        resolved_full_name = user.get("full_name") or resolved_username

        user_payload = {
            "id": uid,
            "user_id": uid,
            "role": actual_role,
            "username": resolved_username,
            "full_name": resolved_full_name,
            "fullName": resolved_full_name,
            "email": user.get("email") or "",
            "employee_id": user.get("employee_id") or resolved_username,
            "position": user.get("position") or ("Head of Office" if actual_role == "head_of_office" else "BPLO Personnel"),
            "barangay": user.get("barangay") or "",
            "address": user.get("address") or "",
            "postal_code": user.get("postal_code") or "4025",
            "allowed_pages": permissions,
            "permissions": permissions,
        }

        log_activity("Signed in", "", user_id=uid, actor=resolved_full_name, role=actual_role)
        return jsonify({
            "status": "success",
            "role": actual_role,
            "allowed_pages": permissions,
            "permissions": permissions,
            "user": user_payload,
            "token": issue_token(uid, actual_role, permissions, user["password_hash"]),
            "expires_in": TOKEN_MAX_AGE_SECONDS,
        }), 200
    except Exception as e:
        app.logger.exception("Login failed")
        return _error(e)


@app.route("/api/register", methods=["POST"])
@require_role("head_of_office")
def register():
    """Creates a Head of Office or Personnel account with strict module permissions."""
    try:
        data = request.get_json(silent=True) or {}
        role = normalize_role(data.get("role", "personnel"))
        if role == "viewer":
            return jsonify({
                "status": "error",
                "message": "Viewers do not need an account. Select Viewer on sign-in for direct read-only access.",
            }), 400

        full_name = (data.get("full_name") or data.get("name") or "").strip()
        raw_username = (data.get("username") or data.get("employee_id") or "").strip()
        raw_email = (data.get("email") or "").strip().lower()
        password = data.get("password") or ""
        position = (data.get("position") or ("Head of Office" if role == "head_of_office" else "BPLO Personnel")).strip()
        barangay = (data.get("barangay") or "").strip()
        address = (data.get("address") or "").strip()
        postal_code = (data.get("postal_code") or "4025").strip()

        if not full_name or not (raw_username or raw_email) or not password:
            return jsonify({
                "status": "error",
                "message": "Full Name, Username/Email, and Password are required.",
            }), 400

        if len(password) < 6:
            return jsonify({"status": "error", "message": "Password must be at least 6 characters."}), 400

        username_val = raw_username or raw_email

        with get_engine().begin() as conn:
            schema = _get_users_schema(conn)
            pk = schema["pk"]
            cols = schema["cols"]
            nullable = schema["nullable"]

            # Check duplicate username / employee_id safely
            if "username" in cols:
                dup_user = conn.execute(
                    text(f"SELECT {pk} FROM users WHERE LOWER(username) = LOWER(:uname) LIMIT 1"),
                    {"uname": username_val},
                ).first()
                if dup_user:
                    return jsonify({"status": "error", "message": "This Username is already taken."}), 409

            if "employee_id" in cols and username_val:
                dup_emp = conn.execute(
                    text(f"SELECT {pk} FROM users WHERE LOWER(employee_id) = LOWER(:emp_id) LIMIT 1"),
                    {"emp_id": username_val},
                ).first()
                if dup_emp:
                    return jsonify({"status": "error", "message": "This Employee ID / Username already exists."}), 409

            # Handle optional email safely whether users.email is nullable or NOT NULL
            if raw_email:
                email_to_store = raw_email
            elif nullable.get("email", True):
                email_to_store = None
            else:
                safe_slug = "".join(ch for ch in username_val.lower() if ch.isalnum() or ch in "._-") or "staff"
                email_to_store = f"{safe_slug}@cabuyao.local"

            if email_to_store and "email" in cols:
                dup_email = conn.execute(
                    text(f"SELECT {pk} FROM users WHERE LOWER(email) = LOWER(:email) LIMIT 1"),
                    {"email": email_to_store},
                ).first()
                if dup_email:
                    return jsonify({"status": "error", "message": "An account with this Email already exists."}), 409

            insert_data = {
                "role": role,
                "full_name": full_name,
                "username": username_val,
                "email": email_to_store,
                "password_hash": generate_password_hash(password),
                "address": address,
                "postal_code": postal_code,
                "barangay": barangay,
                "employee_id": username_val,
                "position": position,
            }

            valid_cols = [c for c in insert_data.keys() if c in cols]
            col_list = ", ".join(valid_cols)
            val_list = ", ".join(f":{c}" for c in valid_cols)

            new_user_id = conn.execute(
                text(f"INSERT INTO users ({col_list}) VALUES ({val_list}) RETURNING {pk}"),
                {c: insert_data[c] for c in valid_cols},
            ).scalar()

            extracted_perms = _extract_permissions(data)
            requested_perms = (
                extracted_perms
                if extracted_perms is not None
                else DEFAULT_ROLE_PERMISSIONS.get(role, DEFAULT_ROLE_PERMISSIONS["personnel"])
            )
            saved_perms = _set_user_permissions(conn, new_user_id, requested_perms)

        log_activity("Created account", f"{full_name or username_val} ({role.replace('_', ' ')})")
        return jsonify({
            "status": "success",
            "message": "Account created successfully.",
            "user": {
                "id": new_user_id,
                "user_id": new_user_id,
                "role": role,
                "username": username_val,
                "full_name": full_name,
                "fullName": full_name,
                "email": raw_email,
                "employee_id": username_val,
                "position": position,
                "barangay": barangay,
                "address": address,
                "postal_code": postal_code,
                "allowed_pages": saved_perms,
                "permissions": saved_perms,
            },
        }), 201
    except Exception as e:
        return _error(e)


@app.route("/api/users", methods=["GET"])
@require_role("head_of_office")
def list_users():
    """Returns all Head of Office and Personnel accounts and their allowed modules."""
    try:
        with get_engine().begin() as conn:
            schema = _get_users_schema(conn)
            pk = schema["pk"]
            users_res = conn.execute(text(f"SELECT * FROM users ORDER BY {pk} ASC")).mappings().all()
            try:
                perms_res = conn.execute(text("SELECT user_id, page_name FROM user_permissions")).mappings().all()
            except Exception:
                perms_res = []

        perms_by_user = {}
        for p in perms_res:
            perms_by_user.setdefault(p["user_id"], []).append(p["page_name"])

        users_list = []
        for u in users_res:
            u_dict = dict(u)
            u_dict.pop("password_hash", None)
            uid = u_dict[pk]
            norm_role = normalize_role(u_dict.get("role"))
            if norm_role == "viewer":
                continue

            resolved_username = u_dict.get("username") or u_dict.get("employee_id") or u_dict.get("email") or f"user_{uid}"
            user_perms = perms_by_user.get(
                uid,
                DEFAULT_ROLE_PERMISSIONS.get(norm_role, DEFAULT_ROLE_PERMISSIONS["personnel"]),
            )

            u_dict["id"] = uid
            u_dict["user_id"] = uid
            u_dict["role"] = norm_role
            u_dict["username"] = resolved_username
            if str(u_dict.get("email") or "").endswith("@cabuyao.local"):
                u_dict["email"] = ""
            u_dict["allowed_pages"] = user_perms
            u_dict["permissions"] = user_perms
            users_list.append(u_dict)

        return jsonify({"status": "success", "users": users_list}), 200
    except Exception as e:
        return _error(e)


@app.route("/api/users", methods=["POST"])
@require_role("head_of_office")
def create_user():
    return register()


@app.route("/api/users/<int:user_id>", methods=["PUT"])
@require_role("head_of_office")
def update_user(user_id):
    try:
        data = request.get_json(silent=True) or {}
        with get_engine().begin() as conn:
            schema = _get_users_schema(conn)
            pk = schema["pk"]
            cols = schema["cols"]

            existing = conn.execute(
                text(f"SELECT * FROM users WHERE {pk} = :uid"),
                {"uid": user_id},
            ).mappings().first()

            if not existing:
                return jsonify({"status": "error", "message": "User not found."}), 404

            role = normalize_role(data.get("role", existing.get("role")))
            if role == "viewer":
                role = "personnel"

            full_name = (data.get("full_name") if "full_name" in data else existing.get("full_name")) or ""
            username = (data.get("username") if "username" in data else existing.get("username")) or existing.get("employee_id")
            email = (data.get("email") if "email" in data else existing.get("email"))
            employee_id = data.get("employee_id") if "employee_id" in data else (existing.get("employee_id") or username)
            position = data.get("position") if "position" in data else existing.get("position")
            barangay = data.get("barangay") if "barangay" in data else existing.get("barangay")
            address = data.get("address") if "address" in data else existing.get("address")
            postal_code = data.get("postal_code") if "postal_code" in data else existing.get("postal_code")

            new_password = (data.get("password") or "").strip()
            if new_password and len(new_password) < 8:
                return jsonify({"status": "error", "message": "The new password must be at least 8 characters."}), 400
            password_hash = generate_password_hash(new_password) if new_password else existing["password_hash"]

            update_data = {
                "role": role,
                "full_name": full_name,
                "username": username,
                "email": email,
                "password_hash": password_hash,
                "employee_id": employee_id,
                "position": position,
                "barangay": barangay,
                "address": address,
                "postal_code": postal_code,
            }
            valid_cols = [c for c in update_data.keys() if c in cols]
            set_clause = ", ".join(f"{c} = :{c}" for c in valid_cols)

            forget_session_checks()
            conn.execute(
                text(f"UPDATE users SET {set_clause} WHERE {pk} = :uid"),
                {**{c: update_data[c] for c in valid_cols}, "uid": user_id},
            )

            extracted_perms = _extract_permissions(data)
            if extracted_perms is not None:
                saved_perms = _set_user_permissions(conn, user_id, extracted_perms)
            else:
                saved_perms = _get_user_permissions(conn, user_id, role)

        changes = []
        if new_password:
            changes.append("password reset")
        if normalize_role(existing.get("role")) != role:
            changes.append(f"role changed to {role.replace('_', ' ')}")
        if extracted_perms is not None:
            changes.append("pages: " + (", ".join(saved_perms) or "none"))
        log_activity("Updated account", f"{full_name or username}" + (f" — {'; '.join(changes)}" if changes else ""))
        return jsonify({
            "status": "success",
            "message": "User account and permissions updated.",
            "user": {
                "id": user_id,
                "user_id": user_id,
                "role": role,
                "username": username,
                "full_name": full_name,
                "fullName": full_name,
                "email": email or "",
                "employee_id": employee_id,
                "position": position,
                "barangay": barangay,
                "address": address,
                "postal_code": postal_code,
                "allowed_pages": saved_perms,
                "permissions": saved_perms,
            },
        }), 200
    except Exception as e:
        return _error(e)


@app.route("/api/me/password", methods=["POST"])
@require_role("personnel")
def change_own_password():
    """Signed-in Head of Office or Personnel changes their own password.
    The current password is required, so a borrowed session can't lock the owner out."""
    try:
        data = request.get_json(silent=True) or {}
        current_password = data.get("current_password") or ""
        new_password = data.get("new_password") or ""

        if not current_password or not new_password:
            return jsonify({"status": "error", "message": "Please enter your current and new password."}), 400
        if len(new_password) < 8:
            return jsonify({"status": "error", "message": "The new password must be at least 8 characters."}), 400
        if new_password == current_password:
            return jsonify({"status": "error", "message": "The new password must be different from the current one."}), 400

        user_id = g.auth.get("uid")
        with get_engine().begin() as conn:
            pk = _get_users_schema(conn)["pk"]
            user = conn.execute(
                text(f"SELECT password_hash FROM users WHERE {pk} = :uid"),
                {"uid": user_id},
            ).mappings().first()

            if not user:
                return jsonify({"status": "error", "message": "Account not found. Please sign in again."}), 404
            if not check_password_hash(user["password_hash"], current_password):
                return jsonify({"status": "error", "message": "Your current password is incorrect."}), 400

            new_hash = generate_password_hash(new_password)
            forget_session_checks()
            conn.execute(
                text(f"UPDATE users SET password_hash = :ph WHERE {pk} = :uid"),
                {"ph": new_hash, "uid": user_id},
            )
            pages = _get_user_permissions(conn, user_id, g.auth["role"])

        log_activity("Changed own password")
        # The change ends every older session, including this one, so hand
        # this browser a fresh token to stay signed in.
        return jsonify({
            "status": "success",
            "message": "Your password has been changed. Other devices have been signed out.",
            "token": issue_token(user_id, g.auth["role"], pages, new_hash),
            "expires_in": TOKEN_MAX_AGE_SECONDS,
        }), 200
    except Exception as e:
        return _error(e)


@app.route("/api/users/<int:user_id>", methods=["DELETE"])
@require_role("head_of_office")
def delete_user(user_id):
    try:
        with get_engine().begin() as conn:
            schema = _get_users_schema(conn)
            pk = schema["pk"]
            try:
                conn.execute(text("DELETE FROM user_permissions WHERE user_id = :uid"), {"uid": user_id})
            except Exception:
                pass
            removed_name = _actor_name(conn, user_id)
            forget_session_checks()
            res = conn.execute(text(f"DELETE FROM users WHERE {pk} = :uid"), {"uid": user_id})
            if res.rowcount == 0:
                return jsonify({"status": "error", "message": "User not found."}), 404
        log_activity("Removed account", removed_name or f"Account #{user_id}")
        return jsonify({"status": "success", "message": "User deleted successfully."}), 200
    except Exception as e:
        return _error(e)


# ------------------------------------------------------------------
# BUSINESS & PREDICTION ENDPOINTS
# ------------------------------------------------------------------
def _parse_filter(value):
    if not value:
        return []
    if isinstance(value, list):
        items = [str(v) for v in value]
    else:
        text_value = str(value).strip()
        if text_value.startswith("["):
            try:
                items = [str(v) for v in json.loads(text_value)]
            except ValueError:
                items = []
        elif "," in text_value:
            items = text_value.split(",")
        else:
            items = [text_value]
    items = [i.strip().upper() for i in items if i.strip()]
    return [] if (not items or "ALL" in items) else items


@app.route("/api/businesses", methods=["GET"])
@require_role("viewer")
def get_businesses():
    try:
        page = int(request.args.get("page", 1))
        limit_param = request.args.get("limit")
        limit = int(limit_param) if limit_param is not None else None

        rows, total = _paginated_query(
            "SELECT * FROM businesses ORDER BY business_id, year, quarter",
            page, limit,
            "SELECT COUNT(*) FROM businesses",
        )
        for r in rows:
            r["compliance_status"] = normalize_business_status_value(r.get("compliance_status"))
        return jsonify({"rows": rows, "page": page, "limit": limit, "total": total}), 200
    except Exception as e:
        return _error(e)


@app.route("/api/businesses/stats-summary", methods=["GET", "POST"])
@require_role("viewer")
def get_businesses_stats_summary():
    try:
        with get_engine().begin() as conn:
            result = conn.execute(text("SELECT * FROM businesses"))
            rows = [dict(row) for row in result.mappings()]
        if not rows:
            return jsonify({"status": "success", "stats": {}, "total": 0}), 200

        import pandas as pd
        from src.utils.clean_dataset import build_stats
        df = pd.DataFrame(rows)
        df["compliance_status"] = df["compliance_status"].apply(normalize_business_status_value)

        payload = request.get_json(silent=True) or {}
        size_filter = _parse_filter(request.args.get("business_size") or payload.get("business_size"))
        cat_filter = _parse_filter(request.args.get("business_category") or payload.get("business_category"))
        brgy_filter = _parse_filter(request.args.get("barangay") or payload.get("barangay"))
        status_filter = _parse_filter(
            request.args.get("compliance_status")
            or request.args.get("status")
            or payload.get("compliance_status")
            or payload.get("status")
        )
        status_filter = [normalize_business_status_value(s) for s in status_filter]

        if size_filter and "business_size" in df.columns:
            df = df[df["business_size"].astype(str).str.upper().isin(size_filter)]
        if cat_filter and "business_category" in df.columns:
            df = df[df["business_category"].astype(str).str.upper().isin(cat_filter)]
        if brgy_filter and "barangay" in df.columns:
            df = df[df["barangay"].astype(str).str.upper().isin(brgy_filter)]
        if status_filter and "compliance_status" in df.columns:
            df = df[df["compliance_status"].isin(status_filter)]

        stats = build_stats(df)
        return jsonify({"status": "success", "stats": stats, "total": int(len(df))}), 200
    except Exception as e:
        return _error(e)


def _upsert_businesses(rows, batch_id=None):
    """Insert or update business records. With a batch_id, the previous
    version of every touched record is kept so the upload can be undone."""
    skipped = []
    valid_rows = []

    for i, row in enumerate(rows):
        row["compliance_status"] = normalize_business_status_value(row.get("compliance_status"))
        missing = [f for f in REQUIRED_FIELDS if row.get(f) in (None, "")]
        if missing:
            skipped.append({"row": i, "missing": missing})
        else:
            valid_rows.append(row)

    inserted = 0
    if valid_rows:
        # One transaction: the backup and the records are saved together or not at all.
        with get_engine().begin() as conn:
            for i in range(0, len(valid_rows), BULK_CHUNK):
                chunk = valid_rows[i:i + BULK_CHUNK]
                if batch_id is not None:
                    _backup_rows(conn, batch_id, chunk)
                inserted += _bulk_upsert(conn, chunk)
                print(f">>> Chunk uploaded... ({inserted} rows saved so far)")

    return inserted, skipped


# ------------------------------------------------------------------
# UPLOAD HISTORY: each upload is a batch that can be undone.
# Before records are overwritten their previous values are kept in
# upload_backups (previous = NULL means the record was new).
# ------------------------------------------------------------------
_uploads_ready = False


def _ensure_upload_tables(conn):
    global _uploads_ready
    if _uploads_ready:
        return
    conn.execute(text("""
        CREATE TABLE IF NOT EXISTS upload_batches (
            id BIGSERIAL PRIMARY KEY,
            uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            user_id BIGINT,
            actor TEXT,
            filename TEXT,
            rows_saved INTEGER DEFAULT 0,
            rows_new INTEGER DEFAULT 0,
            rows_updated INTEGER DEFAULT 0,
            undone_at TIMESTAMPTZ,
            undone_by TEXT
        )
    """))
    conn.execute(text("""
        CREATE TABLE IF NOT EXISTS upload_backups (
            batch_id BIGINT NOT NULL REFERENCES upload_batches(id) ON DELETE CASCADE,
            business_id TEXT NOT NULL,
            year INTEGER NOT NULL,
            quarter TEXT NOT NULL,
            previous JSONB,
            PRIMARY KEY (batch_id, business_id, year, quarter)
        )
    """))
    # "merge" adds/updates records; "replace" swapped out every record.
    conn.execute(text("ALTER TABLE upload_batches ADD COLUMN IF NOT EXISTS mode TEXT NOT NULL DEFAULT 'merge'"))
    _uploads_ready = True


_status_values_ready = False


def _ensure_status_values():
    """Let the compliance_status column store RENEW and NEW (it was created
    for FULL / PARTIAL / DELINQUENT). Runs outside a transaction, as
    Postgres requires for new enum values."""
    global _status_values_ready
    if _status_values_ready:
        return
    with read_conn() as conn:
        for value in ("RENEW", "NEW"):
            conn.execute(text(f"ALTER TYPE compliance_enum ADD VALUE IF NOT EXISTS '{value}'"))
    _status_values_ready = True


# Rows go to the database as one array per column, so a chunk of thousands
# of records is a single statement (one round trip) instead of one per row.
UPSERT_BUSINESS_SQL = """
    INSERT INTO businesses (
        business_id, business_size, business_category, barangay,
        year, quarter, official_tax_due, tax_paid, compliance_status
    )
    SELECT business_id, CAST(business_size AS business_size_enum), business_category,
           CAST(barangay AS barangay_enum), year, CAST(quarter AS quarter_enum),
           official_tax_due, tax_paid, CAST(compliance_status AS compliance_enum)
    FROM unnest(
        CAST(:business_id AS TEXT[]), CAST(:business_size AS TEXT[]), CAST(:business_category AS TEXT[]),
        CAST(:barangay AS TEXT[]), CAST(:year AS INTEGER[]), CAST(:quarter AS TEXT[]),
        CAST(:official_tax_due AS NUMERIC[]), CAST(:tax_paid AS NUMERIC[]), CAST(:compliance_status AS TEXT[])
    ) AS r(business_id, business_size, business_category, barangay, year, quarter,
           official_tax_due, tax_paid, compliance_status)
    ON CONFLICT (business_id, year, quarter)
    DO UPDATE SET
        business_size = EXCLUDED.business_size,
        business_category = EXCLUDED.business_category,
        barangay = EXCLUDED.barangay,
        official_tax_due = EXCLUDED.official_tax_due,
        tax_paid = EXCLUDED.tax_paid,
        compliance_status = EXCLUDED.compliance_status
"""
BUSINESS_COLUMNS = ("business_id", "business_size", "business_category", "barangay", "year", "quarter",
                    "official_tax_due", "tax_paid", "compliance_status")
BULK_CHUNK = 5000


def _bulk_upsert(conn, rows):
    """Insert or update records, BULK_CHUNK per statement. A key that appears
    twice keeps its last row (one statement can't update a row twice)."""
    latest = {}
    for r in rows:
        latest[(str(r["business_id"]), int(r["year"]), str(r["quarter"]))] = r
    rows = list(latest.values())
    for i in range(0, len(rows), BULK_CHUNK):
        chunk = rows[i:i + BULK_CHUNK]
        params = {c: [r.get(c) for r in chunk] for c in BUSINESS_COLUMNS}
        params["business_id"] = [str(v) for v in params["business_id"]]
        params["year"] = [int(v) for v in params["year"]]
        for c in ("official_tax_due", "tax_paid"):
            params[c] = [None if v is None else float(v) for v in params[c]]
        conn.execute(text(UPSERT_BUSINESS_SQL), params)
    return len(rows)


def _replace_businesses(rows, batch_id):
    """Swap every business record for `rows`, in one transaction. The old
    records are copied into the batch's backup first, so Undo can bring them
    back. Their predictions are removed with them (generate again after)."""
    with get_engine().begin() as conn:
        conn.execute(text("""
            INSERT INTO upload_backups (batch_id, business_id, year, quarter, previous)
            SELECT :b, CAST(business_id AS TEXT), year, CAST(quarter AS TEXT),
                   jsonb_build_object(
                       'business_size', CAST(business_size AS TEXT),
                       'business_category', business_category,
                       'barangay', CAST(barangay AS TEXT),
                       'official_tax_due', official_tax_due,
                       'tax_paid', tax_paid,
                       'compliance_status', CAST(compliance_status AS TEXT))
            FROM businesses
            ON CONFLICT DO NOTHING
        """), {"b": batch_id})
        replaced = conn.execute(text("DELETE FROM businesses")).rowcount
        saved = _bulk_upsert(conn, rows)
    return saved, replaced


def _start_upload_batch(filename, mode="merge"):
    auth = getattr(g, "auth", None) or {}
    with get_engine().begin() as conn:
        _ensure_upload_tables(conn)
        actor = _actor_name(conn, auth.get("uid")) or "Unknown"
        return conn.execute(
            text("INSERT INTO upload_batches (user_id, actor, filename, mode) VALUES (:uid, :actor, :fn, :mode) RETURNING id"),
            {"uid": auth.get("uid"), "actor": actor, "fn": filename, "mode": mode},
        ).scalar()


def _backup_rows(conn, batch_id, chunk):
    keys = {(str(r["business_id"]), int(r["year"]), str(r["quarter"])) for r in chunk}
    ids = [k[0] for k in keys]
    years = [k[1] for k in keys]
    quarters = [k[2] for k in keys]
    existing = conn.execute(
        text("""
            SELECT b.* FROM businesses b
            JOIN unnest(CAST(:ids AS TEXT[]), CAST(:years AS INTEGER[]), CAST(:quarters AS TEXT[]))
                 AS k(business_id, year, quarter)
              ON CAST(b.business_id AS TEXT) = k.business_id AND b.year = k.year AND CAST(b.quarter AS TEXT) = k.quarter
        """),
        {"ids": ids, "years": years, "quarters": quarters},
    ).mappings().all()
    previous = {}
    for row in existing:
        data = {k: (float(v) if hasattr(v, "is_finite") else v) for k, v in dict(row).items()
                if k in ("business_size", "business_category", "barangay", "official_tax_due", "tax_paid", "compliance_status")}
        previous[(str(row["business_id"]), int(row["year"]), str(row["quarter"]))] = json.dumps(data, default=str)
    keys = list(keys)
    conn.execute(
        text("""
            INSERT INTO upload_backups (batch_id, business_id, year, quarter, previous)
            SELECT :batch, k.business_id, k.year, k.quarter, CAST(k.previous AS JSONB)
            FROM unnest(CAST(:ids AS TEXT[]), CAST(:years AS INTEGER[]), CAST(:quarters AS TEXT[]),
                        CAST(:previous AS TEXT[])) AS k(business_id, year, quarter, previous)
            ON CONFLICT DO NOTHING
        """),
        {"batch": batch_id, "ids": [k[0] for k in keys], "years": [k[1] for k in keys],
         "quarters": [k[2] for k in keys], "previous": [previous.get(k) for k in keys]},
    )


def _finish_upload_batch(batch_id, saved, replaced=None):
    with get_engine().begin() as conn:
        if replaced is not None:
            conn.execute(
                text("UPDATE upload_batches SET rows_saved = :s, rows_new = :s, rows_updated = :r WHERE id = :b"),
                {"s": saved, "r": replaced, "b": batch_id},
            )
            return
        counts = conn.execute(
            text("""
                SELECT COUNT(*) FILTER (WHERE previous IS NULL) AS new_rows,
                       COUNT(*) FILTER (WHERE previous IS NOT NULL) AS updated_rows
                FROM upload_backups WHERE batch_id = :b
            """),
            {"b": batch_id},
        ).mappings().first()
        conn.execute(
            text("UPDATE upload_batches SET rows_saved = :s, rows_new = :n, rows_updated = :u WHERE id = :b"),
            {"s": saved, "n": counts["new_rows"], "u": counts["updated_rows"], "b": batch_id},
        )


@app.route("/api/uploads", methods=["GET"])
@require_role("personnel", page="ingestion")
def list_uploads():
    try:
        with read_conn() as conn:
            _ensure_upload_tables(conn)
            rows = conn.execute(text("""
                SELECT id, uploaded_at, actor, filename, mode, rows_saved, rows_new, rows_updated, undone_at, undone_by
                FROM upload_batches ORDER BY uploaded_at DESC LIMIT 50
            """)).mappings().all()
        latest_active = next((r["id"] for r in rows if r["undone_at"] is None), None)
        out = []
        for r in rows:
            d = dict(r)
            for k in ("uploaded_at", "undone_at"):
                d[k] = d[k].isoformat() if d[k] else None
            d["can_undo"] = d["id"] == latest_active
            out.append(d)
        return jsonify({"status": "success", "uploads": out}), 200
    except Exception as e:
        return _error(e)


@app.route("/api/uploads/<int:batch_id>/undo", methods=["POST"])
@require_role("personnel", page="ingestion")
def undo_upload(batch_id):
    """Undo the most recent upload: remove records it added and restore
    records it changed. Only the latest upload can be undone, so later
    uploads are never silently reverted."""
    try:
        with get_engine().begin() as conn:
            _ensure_upload_tables(conn)
            latest = conn.execute(text(
                "SELECT id FROM upload_batches WHERE undone_at IS NULL ORDER BY uploaded_at DESC LIMIT 1"
            )).scalar()
            if latest != batch_id:
                return jsonify({"status": "error", "message": "Only the most recent upload can be undone."}), 409
            mode = conn.execute(text("SELECT mode FROM upload_batches WHERE id = :b"), {"b": batch_id}).scalar()
            backups = conn.execute(
                text("SELECT business_id, year, quarter, previous FROM upload_backups WHERE batch_id = :b"),
                {"b": batch_id},
            ).mappings().all()
            added, previous = [], []
            for b in backups:
                key = {"business_id": b["business_id"], "year": b["year"], "quarter": b["quarter"]}
                if b["previous"] is None:
                    added.append(key)
                else:
                    prev = b["previous"] if isinstance(b["previous"], dict) else json.loads(b["previous"])
                    previous.append({**key, **{k: prev.get(k) for k in (
                        "business_size", "business_category", "barangay", "official_tax_due", "tax_paid", "compliance_status")}})
            if mode == "replace":
                # This was the latest upload, so every record now is one it added.
                removed = conn.execute(text("DELETE FROM businesses")).rowcount
            else:
                if added:
                    conn.execute(text("""
                        DELETE FROM businesses b
                        USING unnest(CAST(:ids AS TEXT[]), CAST(:years AS INTEGER[]), CAST(:quarters AS TEXT[]))
                              AS k(business_id, year, quarter)
                        WHERE CAST(b.business_id AS TEXT) = k.business_id AND b.year = k.year
                          AND CAST(b.quarter AS TEXT) = k.quarter
                    """), {"ids": [str(a["business_id"]) for a in added], "years": [int(a["year"]) for a in added],
                           "quarters": [str(a["quarter"]) for a in added]})
                removed = len(added)
            restored = _bulk_upsert(conn, previous)
            actor = _actor_name(conn, (getattr(g, "auth", None) or {}).get("uid")) or "Unknown"
            conn.execute(
                text("UPDATE upload_batches SET undone_at = NOW(), undone_by = :a WHERE id = :b"),
                {"a": actor, "b": batch_id},
            )
        log_activity("Undid upload", f"Upload #{batch_id}: {removed:,} records removed, {restored:,} restored", actor=actor)
        return jsonify({
            "status": "success",
            "message": f"Upload undone: {removed:,} records removed and {restored:,} restored. "
                       "Generate predictions again so the reports match.",
        }), 200
    except Exception as e:
        return _error(e)


# ------------------------------------------------------------------
# FIELD INSPECTIONS: follow-up status for businesses with a tax gap.
# ------------------------------------------------------------------
INSPECTION_STATUSES = ["NOT_VISITED", "VISITED_PAID", "VISITED_WILL_PAY", "VISITED_REFUSED", "CLOSED", "NOT_FOUND"]
_inspections_ready = False


def _ensure_inspections_table(conn):
    global _inspections_ready
    if _inspections_ready:
        return
    conn.execute(text("""
        CREATE TABLE IF NOT EXISTS inspections (
            business_id TEXT NOT NULL,
            year INTEGER NOT NULL,
            quarter TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'NOT_VISITED',
            notes TEXT,
            updated_by TEXT,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            PRIMARY KEY (business_id, year, quarter)
        )
    """))
    _inspections_ready = True


@app.route("/api/inspections", methods=["GET"])
@require_role("personnel", page="inspections")
def list_inspections():
    if not FEATURE_FIELD_INSPECTIONS:
        return jsonify({"status": "error", "message": "Not found."}), 404
    try:
        with read_conn() as conn:
            _ensure_inspections_table(conn)
            rows = conn.execute(text(
                "SELECT business_id, year, quarter, status, notes, updated_by, updated_at FROM inspections"
            )).mappings().all()
        return jsonify({"status": "success", "inspections": [
            {**dict(r), "updated_at": r["updated_at"].isoformat() if r["updated_at"] else None} for r in rows
        ]}), 200
    except Exception as e:
        return _error(e)


@app.route("/api/inspections", methods=["PUT"])
@require_role("personnel", page="inspections")
def save_inspection():
    if not FEATURE_FIELD_INSPECTIONS:
        return jsonify({"status": "error", "message": "Not found."}), 404
    try:
        data = request.get_json(silent=True) or {}
        business_id = str(data.get("business_id") or "").strip()
        quarter = str(data.get("quarter") or "").strip().upper()
        status = str(data.get("status") or "NOT_VISITED").strip().upper()
        notes = (data.get("notes") or "").strip()[:1000]
        try:
            year = int(data.get("year"))
        except (TypeError, ValueError):
            year = None
        if not business_id or not year or quarter not in ("Q1", "Q2", "Q3", "Q4"):
            return jsonify({"status": "error", "message": "Business ID, year and quarter are required."}), 400
        if status not in INSPECTION_STATUSES:
            return jsonify({"status": "error", "message": "Unknown inspection status."}), 400
        with get_engine().begin() as conn:
            _ensure_inspections_table(conn)
            actor = _actor_name(conn, g.auth.get("uid")) or "Unknown"
            row = conn.execute(text("""
                INSERT INTO inspections (business_id, year, quarter, status, notes, updated_by, updated_at)
                VALUES (:bid, :year, :quarter, :status, :notes, :actor, NOW())
                ON CONFLICT (business_id, year, quarter) DO UPDATE SET
                    status = EXCLUDED.status, notes = EXCLUDED.notes,
                    updated_by = EXCLUDED.updated_by, updated_at = NOW()
                RETURNING business_id, year, quarter, status, notes, updated_by, updated_at
            """), {"bid": business_id, "year": year, "quarter": quarter, "status": status,
                   "notes": notes, "actor": actor}).mappings().first()
        log_activity("Updated inspection", f"{business_id} ({quarter} {year}): {status.replace('_', ' ').lower()}"
                     + (f" — {notes[:80]}" if notes else ""), actor=actor)
        return jsonify({"status": "success", "inspection": {
            **dict(row), "updated_at": row["updated_at"].isoformat()}}), 200
    except Exception as e:
        return _error(e)


# ------------------------------------------------------------------
# COLLECTION TARGETS: yearly goals for the city and, optionally, each barangay.
# ------------------------------------------------------------------
_targets_ready = False


def _ensure_targets_table(conn):
    global _targets_ready
    if _targets_ready:
        return
    conn.execute(text("""
        CREATE TABLE IF NOT EXISTS collection_targets (
            year INTEGER NOT NULL,
            scope TEXT NOT NULL,
            amount NUMERIC(16, 2) NOT NULL,
            updated_by TEXT,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            PRIMARY KEY (year, scope)
        )
    """))
    _targets_ready = True


@app.route("/api/targets", methods=["GET"])
@require_role("viewer")
def list_targets():
    try:
        with read_conn() as conn:
            _ensure_targets_table(conn)
            rows = conn.execute(text(
                "SELECT year, scope, amount, updated_by, updated_at FROM collection_targets ORDER BY year DESC, scope"
            )).mappings().all()
        return jsonify({"status": "success", "targets": [
            {**dict(r), "amount": float(r["amount"]), "updated_at": r["updated_at"].isoformat() if r["updated_at"] else None}
            for r in rows
        ]}), 200
    except Exception as e:
        return _error(e)


@app.route("/api/targets", methods=["PUT"])
@require_role("head_of_office")
def save_targets():
    """Body: {"year": 2026, "targets": {"CITY": 300000000, "MAMATID": 20000000, ...}}.
    An empty or zero amount removes that target."""
    try:
        data = request.get_json(silent=True) or {}
        try:
            year = int(data.get("year"))
        except (TypeError, ValueError):
            return jsonify({"status": "error", "message": "Choose a year."}), 400
        targets = data.get("targets") or {}
        if not isinstance(targets, dict):
            return jsonify({"status": "error", "message": "Targets must be a list of amounts."}), 400
        with get_engine().begin() as conn:
            _ensure_targets_table(conn)
            actor = _actor_name(conn, g.auth.get("uid")) or "Unknown"
            saved = 0
            for scope, amount in targets.items():
                scope = str(scope).strip().upper()
                try:
                    value = float(amount) if amount not in (None, "") else 0.0
                except (TypeError, ValueError):
                    return jsonify({"status": "error", "message": f"The target for {scope} is not a number."}), 400
                if value < 0:
                    return jsonify({"status": "error", "message": "Targets can't be negative."}), 400
                if value > 1e12:
                    return jsonify({"status": "error", "message": f"The target for {scope.title()} is too large. Check the number of digits."}), 400
                if value == 0:
                    conn.execute(text("DELETE FROM collection_targets WHERE year = :y AND scope = :s"), {"y": year, "s": scope})
                else:
                    conn.execute(text("""
                        INSERT INTO collection_targets (year, scope, amount, updated_by, updated_at)
                        VALUES (:y, :s, :a, :by, NOW())
                        ON CONFLICT (year, scope) DO UPDATE SET amount = EXCLUDED.amount,
                            updated_by = EXCLUDED.updated_by, updated_at = NOW()
                    """), {"y": year, "s": scope, "a": value, "by": actor})
                    saved += 1
        city = targets.get("CITY")
        log_activity("Set collection targets", f"{year}: city target "
                     + (f"₱{float(city):,.0f}" if city not in (None, "", 0) else "removed")
                     + f", {max(0, saved - (1 if city else 0))} barangay target(s)", actor=actor)
        return jsonify({"status": "success", "message": f"Targets for {year} saved."}), 200
    except Exception as e:
        return _error(e)


# ------------------------------------------------------------------
# SESSION RENEWAL: "Stay signed in" before the token expires.
# ------------------------------------------------------------------
@app.route("/api/session/refresh", methods=["POST"])
@require_role("viewer")
def refresh_session():
    auth = g.auth
    if auth["role"] == "viewer":
        token = issue_token(0, "viewer", DEFAULT_ROLE_PERMISSIONS["viewer"])
    else:
        with get_engine().begin() as conn:
            pk = _get_users_schema(conn)["pk"]
            user = conn.execute(text(f"SELECT password_hash FROM users WHERE {pk} = :uid"),
                                {"uid": auth.get("uid")}).mappings().first()
            pages = _get_user_permissions(conn, auth.get("uid"), auth["role"])
        token = issue_token(auth.get("uid"), auth["role"], pages, user["password_hash"])
    return jsonify({"status": "success", "token": token, "expires_in": TOKEN_MAX_AGE_SECONDS}), 200


@app.route("/api/businesses/import", methods=["POST"])
@require_role("personnel", page="ingestion")
def import_businesses():
    try:
        payload = request.get_json(silent=True)
        if not payload:
            return jsonify({"message": "No data received"}), 400
        rows = payload.get("businesses") if isinstance(payload, dict) else payload
        if not rows or not isinstance(rows, list):
            return jsonify({"message": "No business records found"}), 400

        batch_id = _start_upload_batch("JSON import")
        inserted, skipped = _upsert_businesses(rows, batch_id)
        _finish_upload_batch(batch_id, inserted)
        log_activity("Uploaded data", f"{inserted:,} records imported, {len(skipped):,} skipped")

        return jsonify({
            "status": "success",
            "message": f"{inserted} records saved. {len(skipped)} skipped.",
            "rows_uploaded": inserted,
            "rows_skipped": skipped,
        }), 200
    except Exception as e:
        return _error(e)


@app.route("/api/businesses/preview", methods=["POST"])
@require_role("personnel", page="ingestion")
def preview_businesses_file():
    try:
        if "file" not in request.files:
            return jsonify({"message": "No file uploaded."}), 400

        file_storage = request.files["file"]
        if not file_storage.filename:
            return jsonify({"message": "No file selected."}), 400

        from src.utils.clean_dataset import read_uploaded_file
        from src.utils.dataset_prep import prepare_dataset
        raw_df = read_uploaded_file(file_storage)
        cleaned_df, notes = prepare_dataset(raw_df)
        missing = [c for c in ("business_size", "business_category") if c not in cleaned_df.columns]
        if missing:
            return jsonify({"message": "The file has no " + " or ".join(c.replace("_", " ") for c in missing)
                            + " column. Found: " + ", ".join(map(str, raw_df.columns)) + "."}), 400

        return jsonify({
            "status": "success",
            "notes": notes,
            "source_rows": int(len(raw_df)),
            "total_rows": int(len(cleaned_df)),
            "available_sizes": sorted(cleaned_df["business_size"].dropna().unique().tolist()),
            "available_categories": sorted(cleaned_df["business_category"].dropna().unique().tolist()),
            "available_statuses": ["RENEW", "NEW"],
            "size_category_pairs": cleaned_df[["business_size", "business_category"]].to_dict(orient="records"),
        }), 200
    except ValueError as e:
        return jsonify({"message": str(e)}), 400
    except Exception as e:
        return _error(e)


@app.route("/api/businesses/upload", methods=["POST"])
@require_role("personnel", page="ingestion")
def upload_businesses_file():
    print("\n>>> 1. NEW UPLOAD REQUEST RECEIVED FROM FRONTEND")
    try:
        if "file" not in request.files:
            return jsonify({"message": "No file uploaded."}), 400

        file_storage = request.files["file"]
        print(f">>> 2. Reading Excel file: {file_storage.filename}")

        raw_status_filter = _parse_filter(
            request.form.get("compliance_status") or request.form.get("business_status") or request.form.get("status")
        )
        norm_status_filter = [normalize_business_status_value(s) for s in raw_status_filter]

        filters = {
            "business_size": _parse_filter(request.form.get("business_size")),
            "business_category": _parse_filter(request.form.get("business_category")),
            "barangay": _parse_filter(request.form.get("barangay")),
            "compliance_status": norm_status_filter,
        }

        replace_all = str(request.form.get("replace") or "").lower() in ("1", "true", "yes")
        if replace_all and g.auth.get("role") != "head_of_office":
            return jsonify({"message": "Only the Head of Office can replace all records."}), 403

        from src.utils.clean_dataset import validate_dataset, build_stats, read_uploaded_file
        from src.utils.dataset_prep import prepare_dataset, unknown_barangays
        raw_df = read_uploaded_file(file_storage)
        cleaned_df, notes = prepare_dataset(raw_df)
        print(">>> 3. File parsed and cleaned successfully", notes)

        unknown = unknown_barangays(cleaned_df)
        if unknown:
            return jsonify({
                "status": "error",
                "message": "Dataset validation failed.",
                "errors": [f"Unknown barangay: {b}. Use one of Cabuyao's 18 barangays." for b in unknown[:50]],
            }), 400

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
                "errors": validation_errors[:200]
                + [f"Columns found in the file: {', '.join(map(str, raw_df.columns))}"],
            }), 400

        rows = cleaned_df.to_dict(orient="records")
        for row in rows:
            for k, v in row.items():
                if _is_missing(v):
                    row[k] = None

            row["year"] = int(row["year"]) if row.get("year") else None
            for key in ("official_tax_due", "tax_paid"):
                if row.get(key) is not None:
                    row[key] = float(row[key])

        print(">>> 4. Attempting database insert...")
        _ensure_status_values()
        replaced = None
        if replace_all:
            incomplete = [i for i, r in enumerate(rows) if any(r.get(f) in (None, "") for f in REQUIRED_FIELDS)]
            if incomplete:
                return jsonify({"message": f"{len(incomplete):,} rows are missing values, so nothing was replaced. "
                                           f"First one: row {incomplete[0] + 2}."}), 400
            batch_id = _start_upload_batch(file_storage.filename, mode="replace")
            inserted, replaced = _replace_businesses(rows, batch_id)
            skipped = []
            _finish_upload_batch(batch_id, inserted, replaced=replaced)
        else:
            batch_id = _start_upload_batch(file_storage.filename)
            inserted, skipped = _upsert_businesses(rows, batch_id)
            _finish_upload_batch(batch_id, inserted)
        print(f">>> 5. DATABASE INSERT SUCCESS! {inserted} rows saved.")

        stats = build_stats(cleaned_df)
        log_activity(
            "Uploaded data",
            f"{file_storage.filename}: {inserted:,} records saved"
            + (f", replacing {replaced:,} earlier records" if replaced is not None else "")
            + (f", {len(skipped):,} skipped" if skipped else ""),
        )

        message = f"{inserted:,} records cleaned, saved, and ready."
        if replaced is not None:
            message = (f"All {replaced:,} earlier records were replaced by {inserted:,} new ones. "
                       "Run Prediction to refresh the forecasts. Undo is available in Upload History.")
        return jsonify({
            "status": "success",
            "notes": notes,
            "replaced": replaced,
            "message": message,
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
@require_role("personnel", page="ingestion")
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

        with get_engine().begin() as conn:
            result = conn.execute(sql, params)
        log_activity(
            "Deleted business record",
            f"{business_id}" + (f" ({quarter} {year})" if year and quarter else "") + f", {result.rowcount} row(s)",
        )

        return jsonify({
            "status": "success",
            "message": f"Deleted {result.rowcount} record(s) for {business_id}.",
            "rows_deleted": result.rowcount,
        }), 200
    except Exception as e:
        return _error(e)


@app.route("/api/predictions/generate", methods=["POST"])
@require_role("personnel", page="ingestion")
def generate_predictions():
    print("\n>>> [1/3] ML PREDICTION TRIGGERED: Starting model training...")
    try:
        from src.model.train import train_and_save_model
        train_and_save_model()

        print(">>> [2/3] Executing pipeline and processing forecasts...")
        from src.model.predict import run_predictions
        result = run_predictions()
        print(">>> [3/3] SUCCESS: Predictions computed and saved to database.")
        log_activity("Generated predictions", result.get("message", ""))
        return jsonify({"status": "success", **result}), 200
    except Exception as e:
        app.logger.exception("Prediction run failed")
        return jsonify({"status": "error", "message": str(getattr(e, "orig", e)).strip()}), 500


_prediction_columns_ready = False


def _ensure_prediction_columns():
    """predictions.tax_due (the assessment) is filled by Run Prediction; make
    sure the column exists before the first run so reads don't fail."""
    global _prediction_columns_ready
    if _prediction_columns_ready:
        return
    with read_conn() as conn:
        conn.execute(text("ALTER TABLE predictions ADD COLUMN IF NOT EXISTS tax_due NUMERIC"))
    _prediction_columns_ready = True


@app.route("/api/predictions", methods=["GET"])
@require_role("viewer")
def get_predictions():
    try:
        _ensure_prediction_columns()
        page = int(request.args.get("page", 1))
        limit_param = request.args.get("limit")
        limit = int(limit_param) if limit_param is not None else None

        year = request.args.get("year")
        quarter = request.args.get("quarter")
        business_size = request.args.get("business_size")

        # Only the columns the pages use, with amounts as plain numbers.
        base_select = """
            SELECT business_id, barangay, business_size, business_category, year, quarter,
                   CAST(forecasted_revenue AS DOUBLE PRECISION) AS forecasted_revenue,
                   CAST(tax_due AS DOUBLE PRECISION) AS tax_due,
                   CAST(actual_collected AS DOUBLE PRECISION) AS actual_collected,
                   CAST(actual_tax_gap AS DOUBLE PRECISION) AS actual_tax_gap,
                   CAST(tax_gap_percentage AS DOUBLE PRECISION) AS tax_gap_percentage,
                   CAST(performance_score AS DOUBLE PRECISION) AS performance_score
            FROM predictions WHERE 1=1"""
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

        rows, total = _paginated_query(base_select, page, limit, count_sql, params)

        return jsonify({"rows": rows, "page": page, "limit": limit, "total": total}), 200
    except Exception as e:
        return _error(e)


@app.route("/api/districts", methods=["GET"])
@require_role("viewer")
def get_districts():
    try:
        _ensure_prediction_columns()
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
                SUM(p.tax_due) / 1000000.0 AS tax_due,
                CASE
                    WHEN SUM(p.tax_due) > 0
                    THEN (SUM(p.actual_collected) / SUM(p.tax_due)) * 100.0
                    ELSE AVG(p.performance_score)
                END AS performance_score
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

        with get_engine().begin() as conn:
            result = conn.execute(text(base_sql), {**params, "limit": limit, "offset": offset})
            rows = [dict(row) for row in result.mappings()]
            total = conn.execute(text("SELECT COUNT(DISTINCT barangay) FROM predictions")).scalar()

        return jsonify({"rows": rows, "page": page, "limit": limit, "total": total}), 200
    except Exception as e:
        return _error(e)


@app.route("/api/stats/count-by", methods=["POST"])
@require_role("viewer")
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
            if key == "compliance_status":
                val = normalize_business_status_value(val)
            counts[val] = counts.get(val, 0) + 1

        result = sorted([[k, v] for k, v in counts.items()], key=lambda x: x[1], reverse=True)

        return jsonify({"result": result}), 200
    except Exception as e:
        return _error(e)


@app.route("/api/stats/barangay-size", methods=["POST"])
@require_role("viewer")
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
    app.run(host="0.0.0.0", debug=os.environ.get("FLASK_DEBUG") == "1", port=5000)
