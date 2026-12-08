import { useState } from "react";
import { KeyRound } from "lucide-react";
import { useApp, API_URL } from "../../context/AppContext";
import { useTheme } from "../../context/ThemeContext";

const EMPTY_FORM = { current: "", next: "", confirm: "" };

export default function ChangePasswordPage() {
  const { currentUser, getAuthHeaders, replaceToken } = useApp();
  const { isDark } = useTheme();

  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null); // { ok: boolean, text: string }

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage(null);

    if (!form.current || !form.next || !form.confirm) {
      setMessage({ ok: false, text: "Please fill in all three fields." });
      return;
    }
    if (form.next.length < 8) {
      setMessage({ ok: false, text: "The new password must be at least 8 characters." });
      return;
    }
    if (form.next !== form.confirm) {
      setMessage({ ok: false, text: "The new passwords do not match." });
      return;
    }
    if (form.next === form.current) {
      setMessage({ ok: false, text: "The new password must be different from the current one." });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`${API_URL}/api/me/password`, {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ current_password: form.current, new_password: form.next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.status !== "success") {
        throw new Error(data.message || "Could not change your password.");
      }
      replaceToken(data);
      setForm(EMPTY_FORM);
      setMessage({
        ok: true,
        text: "Your password has been changed. You stay signed in here; other devices have been signed out.",
      });
    } catch (err) {
      setMessage({ ok: false, text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const headingColor = isDark ? "#f2f3f5" : "#0f172a";
  const mutedColor = isDark ? "#b5bac1" : "#64748b";
  const labelColor = isDark ? "#dbdee1" : undefined;
  const accentColor = isDark ? "#949cf7" : "#2563eb";

  return (
    <div
      style={{
        maxWidth: 460,
        background: isDark ? "#383a40" : "#fff",
        borderRadius: 12,
        border: isDark ? "1px solid #3f4147" : "1px solid #e2e8f0",
        padding: 24,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
        <KeyRound size={18} color={accentColor} />
        <h2 style={{ fontSize: 16, fontWeight: 700, color: headingColor, margin: 0 }}>
          Change Password
        </h2>
      </div>
      <p style={{ fontSize: 12.5, color: mutedColor, marginBottom: 20 }}>
        Signed in as <strong>{currentUser?.username}</strong>. Use at least 8 characters.
      </p>

      <form onSubmit={handleSubmit}>
        {[
          { name: "current", label: "Current Password", autoComplete: "current-password" },
          { name: "next", label: "New Password", autoComplete: "new-password" },
          { name: "confirm", label: "Confirm New Password", autoComplete: "new-password" },
        ].map((field) => (
          <div key={field.name} className="form-group">
            <label className="form-label" style={{ color: labelColor }}>
              {field.label}
            </label>
            <input
              type="password"
              name={field.name}
              autoComplete={field.autoComplete}
              placeholder="••••••••"
              value={form[field.name]}
              onChange={handleChange}
              className="form-input"
            />
          </div>
        ))}

        <button
          type="submit"
          disabled={saving}
          className="btn-primary"
          style={{
            width: "100%",
            justifyContent: "center",
            padding: 11,
            marginTop: 8,
            ...(isDark ? { background: "#5865f2", borderColor: "#5865f2" } : {}),
          }}
        >
          {saving ? "Saving..." : "Change Password"}
        </button>
      </form>

      {message && (
        <div
          style={{
            marginTop: 14,
            padding: "10px 12px",
            borderRadius: 8,
            fontSize: 12.5,
            background: message.ok
              ? isDark ? "#273832" : "#f0fdf4"
              : isDark ? "#3e292d" : "#fef2f2",
            border: `1px solid ${
              message.ok
                ? isDark ? "#4ade80" : "#bbf7d0"
                : isDark ? "#f87171" : "#fecaca"
            }`,
            color: message.ok
              ? isDark ? "#86efac" : "#15803d"
              : isDark ? "#fca5a5" : "#dc2626",
          }}
        >
          {message.text}
        </div>
      )}
    </div>
  );
}
