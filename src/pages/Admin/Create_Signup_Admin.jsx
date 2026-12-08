import { useState, useEffect } from "react";
import { UserPlus, Trash2, Shield, CheckSquare, KeyRound, Search } from "lucide-react";
import { useApp, API_URL, PAGE_DEFINITIONS } from "../../context/AppContext";
import { DISABLED_PAGES } from "../../config/features";

const DEFAULT_PERSONNEL_PAGES = ["analytics", "districts", "heatmap", "reports", "inspections", "lookup", "about"].filter(
  (p) => !DISABLED_PAGES.includes(p)
);
import { useFeedback, InlineAlert } from "../../components/ui/Feedback";
import { SkeletonTable } from "../../components/ui/Skeleton";
import "../../index.css";

const ASSIGNABLE_PAGES = PAGE_DEFINITIONS.filter((p) => p.personnelAssignable);
const PAGE_LABELS = Object.fromEntries(PAGE_DEFINITIONS.map((p) => [p.id, p.label]));

export default function Create_Signup_Admin({ embedded = false }) {
  const { isHeadOfOffice, getAuthHeaders, setScreen } = useApp();
  const { toast, confirm } = useFeedback();

  const [form, setForm] = useState({
    name: "",
    username: "",
    email: "",
    password: "",
    confirmPassword: "",
    pages: DEFAULT_PERSONNEL_PAGES,
  });
  const [users, setUsers] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [loading, setLoading] = useState(false);
  // Form problems show inline; successful actions show as toast notices.
  const [formError, setFormError] = useState("");
  const [resetError, setResetError] = useState("");
  // Inline "Reset password" form: which account it's open for, and its fields.
  const [resetFor, setResetFor] = useState(null);
  const [resetForm, setResetForm] = useState({ password: "", confirm: "" });
  const [resetting, setResetting] = useState(false);
  const [userQuery, setUserQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [userSort, setUserSort] = useState("az");

  const fetchUsers = async () => {
    setLoadingUsers(true);
    try {
      const res = await fetch(`${API_URL}/api/users`, {
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        setUsers(data.users || []);
      }
    } catch (err) {
      console.error("Failed to fetch office accounts:", err);
    } finally {
      setLoadingUsers(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const togglePage = (pageId) => {
    setForm((prev) => ({
      ...prev,
      pages: prev.pages.includes(pageId)
        ? prev.pages.filter((p) => p !== pageId)
        : [...prev.pages, pageId],
    }));
  };

  const handleCreate = async () => {
    setFormError("");

    if (!form.name.trim() || !form.username.trim() || !form.password || !form.confirmPassword) {
      setFormError("Please fill in Full Name, Username, and Password.");
      return;
    }
    if (form.password !== form.confirmPassword) {
      setFormError("Passwords do not match.");
      return;
    }
    if (form.pages.length === 0) {
      setFormError("Please select at least one allowed module.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/users`, {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          full_name: form.name.trim(),
          username: form.username.trim(),
          email: form.email.trim(),
          password: form.password,
          role: "personnel",
          allowed_pages: form.pages,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.status !== "success") {
        throw new Error(data.message || "Failed to create personnel account.");
      }

      toast.success(`Personnel account "${form.username.trim()}" was created.`);
      setForm({
        name: "",
        username: "",
        email: "",
        password: "",
        confirmPassword: "",
        pages: DEFAULT_PERSONNEL_PAGES,
      });
      await fetchUsers();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteUser = async (userObj) => {
    const ok = await confirm({
      title: "Remove personnel account?",
      message: `"${userObj.username}" will lose access immediately and be signed out. This cannot be undone.`,
      confirmLabel: "Remove account",
      danger: true,
    });
    if (!ok) return;
    try {
      const res = await fetch(`${API_URL}/api/users/${userObj.id}`, {
        method: "DELETE",
        headers: getAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.status !== "success") {
        throw new Error(data.message || "Failed to remove user.");
      }
      toast.success(data.message || `Account "${userObj.username}" was removed.`);
      await fetchUsers();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const openReset = (userObj) => {
    setResetFor(resetFor === userObj.id ? null : userObj.id);
    setResetForm({ password: "", confirm: "" });
    setResetError("");
  };

  const handleResetPassword = async (userObj) => {
    setResetError("");
    if (resetForm.password.length < 8) {
      setResetError("The new password must be at least 8 characters.");
      return;
    }
    if (resetForm.password !== resetForm.confirm) {
      setResetError("The new passwords do not match.");
      return;
    }
    setResetting(true);
    try {
      const res = await fetch(`${API_URL}/api/users/${userObj.id}`, {
        method: "PUT",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ password: resetForm.password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.status !== "success") {
        throw new Error(data.message || "Failed to reset the password.");
      }
      toast.success(`Password for "${userObj.username}" was reset. They have been signed out and must use the new password.`);
      setResetFor(null);
      setResetForm({ password: "", confirm: "" });
    } catch (err) {
      setResetError(err.message);
    } finally {
      setResetting(false);
    }
  };

  const cardStyle = {
    background: "var(--tp-surface)",
    borderRadius: 12,
    border: "1px solid var(--tp-border)",
    padding: 24,
  };

  const headingColor = "var(--tp-text)";
  const mutedColor = "var(--tp-muted)";
  const labelColor = undefined;
  const accentColor = "var(--tp-accent-text)";
  const subSurfaceBg = "var(--tp-surface-2)";
  const borderColor = "var(--tp-border)";

  // Search, role filter and sort for the accounts list.
  const q = userQuery.trim().toLowerCase();
  const shownUsers = users
    .filter((u) => roleFilter === "ALL" || u.role === roleFilter)
    .filter(
      (u) =>
        !q ||
        [u.full_name, u.username, u.email, u.position].some((v) => String(v || "").toLowerCase().includes(q))
    )
    .sort((a, b) =>
      userSort === "role"
        ? (a.role === "head_of_office" ? 0 : 1) - (b.role === "head_of_office" ? 0 : 1) ||
          String(a.full_name || a.username).localeCompare(String(b.full_name || b.username))
        : String(a.full_name || a.username).localeCompare(String(b.full_name || b.username)) *
          (userSort === "za" ? -1 : 1)
    );

  if (embedded && !isHeadOfOffice) {
    return (
      <div style={cardStyle}>
        <div style={{ fontSize: 15, fontWeight: 700, color: "var(--tp-danger-text)" }}>
          Restricted Access
        </div>
        <p style={{ fontSize: 13, color: mutedColor, marginTop: 6 }}>
          Only the Head of Office can provision and manage BPLO Personnel accounts.
        </p>
      </div>
    );
  }

  return (
    <div className="stack-on-narrow" style={{ display: "grid", gridTemplateColumns: "1fr 1.2fr", gap: 20, alignItems: "start" }}>
      {/* Create Personnel Form */}
      <div style={cardStyle}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
          <UserPlus size={18} color={accentColor} />
          <h2 style={{ fontSize: 16, fontWeight: 700, color: headingColor, margin: 0 }}>
            Provision BPLO Personnel Account
          </h2>
        </div>
        <p style={{ fontSize: 12.5, color: mutedColor, marginBottom: 20 }}>
          Create role-scoped credentials and assign specific analytical or ingestion modules.
        </p>

        {[
          { name: "name", label: "Full Name", type: "text", placeholder: "e.g. Juan Dela Cruz" },
          { name: "username", label: "Username / Employee ID", type: "text", placeholder: "e.g. bplo.personnel01" },
          { name: "email", label: "Official Email (Optional)", type: "email", placeholder: "e.g. personnel@cabuyao.gov.ph" },
          { name: "password", label: "Temporary Password", type: "password", placeholder: "••••••••" },
          { name: "confirmPassword", label: "Confirm Password", type: "password", placeholder: "••••••••" },
        ].map((field) => (
          <div key={field.name} className="form-group">
            <label className="form-label" style={{ color: labelColor }}>
              {field.label}
            </label>
            <input
              type={field.type}
              name={field.name}
              placeholder={field.placeholder}
              value={form[field.name]}
              onChange={handleChange}
              className="form-input"
            />
          </div>
        ))}

        <div className="form-group">
          <label
            className="form-label"
            style={{ display: "flex", alignItems: "center", gap: 6, color: labelColor }}
          >
            <CheckSquare size={14} color={accentColor} />
            Allowed Modules
          </label>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: 8,
              padding: 12,
              background: subSurfaceBg,
              borderRadius: 8,
              border: `1px solid ${borderColor}`,
            }}
          >
            {ASSIGNABLE_PAGES.map((page) => (
              <label
                key={page.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  fontSize: 12.5,
                  color: "var(--tp-text-2)",
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={form.pages.includes(page.id)}
                  onChange={() => togglePage(page.id)}
                  style={{ accentColor: "var(--tp-accent)" }}
                />
                {page.label}
              </label>
            ))}
          </div>
        </div>

        <button
          onClick={handleCreate}
          disabled={loading}
          className="btn-primary"
          style={{
            width: "100%",
            justifyContent: "center",
            padding: 11,
            marginTop: 8,
          }}
        >
          {loading ? "Creating account..." : "Create Personnel Account"}
        </button>

        {!embedded && (
          <button
            type="button"
            onClick={() => setScreen("login")}
            style={{
              width: "100%",
              marginTop: 10,
              padding: 9,
              borderRadius: 8,
              border: "1px solid var(--tp-border-input)",
              background: "var(--tp-control)",
              color: "var(--tp-text-2)",
              fontSize: 12.5,
              cursor: "pointer",
            }}
          >
            ← Back to Sign In
          </button>
        )}

        {formError && (
          <InlineAlert type="error" style={{ marginTop: 14 }}>
            {formError}
          </InlineAlert>
        )}
      </div>

      {/* Active Office Accounts Directory */}
      <div style={cardStyle}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
          <Shield size={18} color={accentColor} />
          <h3 style={{ fontSize: 16, fontWeight: 700, color: headingColor, margin: 0 }}>
            BPLO Office Accounts
          </h3>
        </div>
        <p style={{ fontSize: 12.5, color: mutedColor, marginBottom: 16 }}>
          Active Head of Office and Personnel accounts registered in Supabase.
        </p>

        {!loadingUsers && users.length > 0 && (
          <div className="tp-table-toolbar">
            <label className="tp-search">
              <Search size={14} aria-hidden="true" />
              <input
                type="search"
                value={userQuery}
                onChange={(e) => setUserQuery(e.target.value)}
                placeholder="Search name, username or email…"
                aria-label="Search accounts"
              />
            </label>
            <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} style={{ width: "auto" }} aria-label="Filter by role">
              <option value="ALL">All roles ({users.length})</option>
              <option value="head_of_office">Head of Office</option>
              <option value="personnel">Personnel</option>
            </select>
            <select value={userSort} onChange={(e) => setUserSort(e.target.value)} style={{ width: "auto" }} aria-label="Sort accounts">
              <option value="az">Name A–Z</option>
              <option value="za">Name Z–A</option>
              <option value="role">Role</option>
            </select>
          </div>
        )}

        {loadingUsers ? (
          <SkeletonTable rows={4} />
        ) : users.length > 0 && shownUsers.length === 0 ? (
          <div style={{ fontSize: 13, color: mutedColor, padding: "20px 0" }}>No account matches your search.</div>
        ) : users.length === 0 ? (
          <div style={{ fontSize: 13, color: mutedColor, padding: "20px 0" }}>
            No office user records found.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {shownUsers.map((u) => {
              const isHead = u.role === "head_of_office";
              return (
                <div
                  key={u.id || u.username}
                  style={{
                    padding: 14,
                    borderRadius: 10,
                    border: `1px solid ${borderColor}`,
                    background: subSurfaceBg,
                  }}
                >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    gap: 12,
                  }}
                >
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ fontSize: 13.5, fontWeight: 700, color: headingColor }}>
                        {u.full_name || u.username}
                      </span>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          padding: "2px 8px",
                          borderRadius: 999,
                          background: isHead ? "var(--tp-accent-soft)" : "var(--tp-control)",
                          color: isHead
                            ? "var(--tp-accent-text)"
                            : "var(--tp-text-2)",
                          border: isHead ? "1px solid var(--tp-accent-border)" : "1px solid var(--tp-border)",
                        }}
                      >
                        {isHead ? "Head of Office" : "Personnel"}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: mutedColor, marginTop: 2 }}>
                      @{u.username} {u.email ? `· ${u.email}` : ""}
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 8 }}>
                      {(u.allowed_pages || []).filter((pid) => !DISABLED_PAGES.includes(pid)).map((pid) => (
                        <span
                          key={pid}
                          style={{
                            fontSize: 10.5,
                            padding: "2px 7px",
                            borderRadius: 6,
                            background: "var(--tp-input)",
                            border: "1px solid var(--tp-border-input)",
                            color: "var(--tp-text-2)",
                          }}
                        >
                          {PAGE_LABELS[pid] || pid}
                        </span>
                      ))}
                    </div>
                  </div>

                  {!isHead && u.id && (
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        onClick={() => openReset(u)}
                        title="Reset password"
                        style={{
                          border: "1px solid var(--tp-border-strong)",
                          background: resetFor === u.id
                            ? "var(--tp-accent-soft)"
                            : "var(--tp-control)",
                          color: "var(--tp-text-2)",
                          borderRadius: 7,
                          padding: "6px 9px",
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                          fontSize: 12,
                        }}
                      >
                        <KeyRound size={13} /> Reset password
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteUser(u)}
                        title="Remove personnel account"
                        style={{
                          border: "1px solid var(--tp-danger-border)",
                          background: "var(--tp-danger-soft)",
                          color: "var(--tp-danger-text)",
                          borderRadius: 7,
                          padding: "6px 9px",
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                          fontSize: 12,
                        }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  )}
                </div>

                {resetFor === u.id && (
                  <div
                    style={{
                      marginTop: 12,
                      paddingTop: 12,
                      borderTop: `1px solid ${borderColor}`,
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr auto auto",
                      gap: 8,
                      alignItems: "center",
                    }}
                  >
                    <input
                      type="password"
                      autoComplete="new-password"
                      placeholder="New password (8+ characters)"
                      value={resetForm.password}
                      onChange={(e) => setResetForm({ ...resetForm, password: e.target.value })}
                      className="form-input"
                    />
                    <input
                      type="password"
                      autoComplete="new-password"
                      placeholder="Confirm new password"
                      value={resetForm.confirm}
                      onChange={(e) => setResetForm({ ...resetForm, confirm: e.target.value })}
                      className="form-input"
                    />
                    <button
                      type="button"
                      className="btn-primary"
                      disabled={resetting}
                      onClick={() => handleResetPassword(u)}
                      style={{
                        fontSize: 12,
                                  }}
                    >
                      {resetting ? "Saving..." : "Save"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setResetFor(null)}
                      style={{
                        fontSize: 12,
                      }}
                    >
                      Cancel
                    </button>
                    {resetError && (
                      <InlineAlert type="error" style={{ gridColumn: "1 / -1" }}>
                        {resetError}
                      </InlineAlert>
                    )}
                  </div>
                )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}