import { useState, useEffect } from "react";
import { UserPlus, Trash2, Shield, CheckSquare, KeyRound } from "lucide-react";
import { useApp, API_URL, PAGE_DEFINITIONS } from "../../context/AppContext";
import { useTheme } from "../../context/ThemeContext";
import "../../index.css";

const ASSIGNABLE_PAGES = PAGE_DEFINITIONS.filter((p) => p.personnelAssignable);

export default function Create_Signup_Admin({ embedded = false }) {
  const { isHeadOfOffice, getAuthHeaders, setScreen } = useApp();
  const { isDark } = useTheme();

  const [form, setForm] = useState({
    name: "",
    username: "",
    email: "",
    password: "",
    confirmPassword: "",
    pages: ["analytics", "districts", "heatmap", "reports", "about"],
  });
  const [users, setUsers] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  // Inline "Reset password" form: which account it's open for, and its fields.
  const [resetFor, setResetFor] = useState(null);
  const [resetForm, setResetForm] = useState({ password: "", confirm: "" });
  const [resetting, setResetting] = useState(false);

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
    setMessage("");

    if (!form.name.trim() || !form.username.trim() || !form.password || !form.confirmPassword) {
      setMessage("❌ Please fill in Full Name, Username, and Password.");
      return;
    }
    if (form.password !== form.confirmPassword) {
      setMessage("❌ Passwords do not match.");
      return;
    }
    if (form.pages.length === 0) {
      setMessage("❌ Please select at least one allowed module.");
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

      setMessage(`✅ Personnel account "${form.username.trim()}" created successfully.`);
      setForm({
        name: "",
        username: "",
        email: "",
        password: "",
        confirmPassword: "",
        pages: ["analytics", "districts", "heatmap", "reports", "about"],
      });
      await fetchUsers();
    } catch (err) {
      setMessage(`❌ ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteUser = async (userObj) => {
    if (!window.confirm(`Remove personnel account "${userObj.username}"?`)) return;
    try {
      const res = await fetch(`${API_URL}/api/users/${userObj.id}`, {
        method: "DELETE",
        headers: getAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.status !== "success") {
        throw new Error(data.message || "Failed to remove user.");
      }
      setMessage(`✅ ${data.message}`);
      await fetchUsers();
    } catch (err) {
      setMessage(`❌ ${err.message}`);
    }
  };

  const openReset = (userObj) => {
    setResetFor(resetFor === userObj.id ? null : userObj.id);
    setResetForm({ password: "", confirm: "" });
  };

  const handleResetPassword = async (userObj) => {
    setMessage("");
    if (resetForm.password.length < 8) {
      setMessage("❌ The new password must be at least 8 characters.");
      return;
    }
    if (resetForm.password !== resetForm.confirm) {
      setMessage("❌ The new passwords do not match.");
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
      setMessage(
        `✅ Password for "${userObj.username}" was reset. They have been signed out and must use the new password.`
      );
      setResetFor(null);
      setResetForm({ password: "", confirm: "" });
    } catch (err) {
      setMessage(`❌ ${err.message}`);
    } finally {
      setResetting(false);
    }
  };

  const cardStyle = {
    background: isDark ? "#383a40" : "#fff",
    borderRadius: 12,
    border: isDark ? "1px solid #3f4147" : "1px solid #e2e8f0",
    padding: 24,
  };

  const headingColor = isDark ? "#f2f3f5" : "#0f172a";
  const mutedColor = isDark ? "#b5bac1" : "#64748b";
  const labelColor = isDark ? "#dbdee1" : undefined;
  const accentColor = isDark ? "#949cf7" : "#2563eb";
  const subSurfaceBg = isDark ? "#2b2d31" : "#f8fafc";
  const borderColor = isDark ? "#3f4147" : "#e2e8f0";

  if (embedded && !isHeadOfOffice) {
    return (
      <div style={cardStyle}>
        <div style={{ fontSize: 15, fontWeight: 700, color: isDark ? "#fca5a5" : "#dc2626" }}>
          Restricted Access
        </div>
        <p style={{ fontSize: 13, color: mutedColor, marginTop: 6 }}>
          Only the Head of Office can provision and manage BPLO Personnel accounts.
        </p>
      </div>
    );
  }

  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1.2fr", gap: 20, alignItems: "start" }}>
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
                  color: isDark ? "#dbdee1" : "#334155",
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={form.pages.includes(page.id)}
                  onChange={() => togglePage(page.id)}
                  style={{ accentColor: isDark ? "#5865f2" : "#2563eb" }}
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
            ...(isDark ? { background: "#5865f2", borderColor: "#5865f2" } : {}),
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
              border: isDark ? "1px solid #3f4147" : "1px solid #cbd5e1",
              background: isDark ? "#2b2d31" : "#fff",
              color: isDark ? "#dbdee1" : "#334155",
              fontSize: 12.5,
              cursor: "pointer",
            }}
          >
            ← Back to Sign In
          </button>
        )}

        {message && (
          <div
            style={{
              marginTop: 14,
              padding: "10px 12px",
              borderRadius: 8,
              fontSize: 12.5,
              background: message.includes("✅")
                ? isDark
                  ? "#273832"
                  : "#f0fdf4"
                : isDark
                ? "#3e292d"
                : "#fef2f2",
              border: `1px solid ${
                message.includes("✅")
                  ? isDark
                    ? "#4ade80"
                    : "#bbf7d0"
                  : isDark
                  ? "#f87171"
                  : "#fecaca"
              }`,
              color: message.includes("✅")
                ? isDark
                  ? "#86efac"
                  : "#15803d"
                : isDark
                ? "#fca5a5"
                : "#dc2626",
            }}
          >
            {message}
          </div>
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

        {loadingUsers ? (
          <div style={{ fontSize: 13, color: mutedColor, padding: "20px 0" }}>
            Loading office accounts...
          </div>
        ) : users.length === 0 ? (
          <div style={{ fontSize: 13, color: mutedColor, padding: "20px 0" }}>
            No office user records found.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {users.map((u) => {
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
                          background: isHead
                            ? isDark
                              ? "rgba(88, 101, 242, 0.22)"
                              : "#dbeafe"
                            : isDark
                            ? "#383a40"
                            : "#e2e8f0",
                          color: isHead
                            ? isDark
                              ? "#c9cdfb"
                              : "#1d4ed8"
                            : isDark
                            ? "#dbdee1"
                            : "#334155",
                          border: isDark && !isHead ? "1px solid #3f4147" : "none",
                        }}
                      >
                        {isHead ? "Head of Office" : "Personnel"}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: mutedColor, marginTop: 2 }}>
                      @{u.username} {u.email ? `· ${u.email}` : ""}
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 8 }}>
                      {(u.allowed_pages || []).map((pid) => (
                        <span
                          key={pid}
                          style={{
                            fontSize: 10.5,
                            padding: "2px 7px",
                            borderRadius: 6,
                            background: isDark ? "#1e1f22" : "#fff",
                            border: isDark ? "1px solid #3f4147" : "1px solid #cbd5e1",
                            color: isDark ? "#dbdee1" : "#475569",
                          }}
                        >
                          {pid}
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
                          border: isDark ? "1px solid #4e5058" : "1px solid #cbd5e1",
                          background: resetFor === u.id
                            ? isDark ? "rgba(88, 101, 242, 0.2)" : "#eff6ff"
                            : isDark ? "#383a40" : "#fff",
                          color: isDark ? "#dbdee1" : "#334155",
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
                          border: isDark ? "1px solid #f87171" : "1px solid #fecaca",
                          background: isDark ? "#3e292d" : "#fef2f2",
                          color: isDark ? "#fca5a5" : "#dc2626",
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
                        ...(isDark ? { background: "#5865f2", borderColor: "#5865f2" } : {}),
                      }}
                    >
                      {resetting ? "Saving..." : "Save"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setResetFor(null)}
                      style={{
                        fontSize: 12,
                        background: isDark ? "#383a40" : undefined,
                        color: isDark ? "#f2f3f5" : undefined,
                        borderColor: isDark ? "#4e5058" : undefined,
                      }}
                    >
                      Cancel
                    </button>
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