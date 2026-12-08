import { useState } from "react";
import { KeyRound } from "lucide-react";
import { useApp, API_URL } from "../../context/AppContext";
import { InlineAlert } from "../../components/ui/Feedback";

const EMPTY_FORM = { current: "", next: "", confirm: "" };

export default function ChangePasswordPage() {
  const { currentUser, getAuthHeaders, replaceToken } = useApp();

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

  const headingColor = "var(--tp-text)";
  const mutedColor = "var(--tp-muted)";

  return (
    <div
      style={{
        maxWidth: 460,
        background: "var(--tp-surface)",
        borderRadius: 12,
        border: "1px solid var(--tp-border)",
        padding: 24,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
        <KeyRound size={18} color="var(--tp-accent-text)" />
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
            <label className="form-label">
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
          }}
        >
          {saving ? "Saving..." : "Change Password"}
        </button>
      </form>

      {message && (
        <InlineAlert type={message.ok ? "success" : "error"} style={{ marginTop: 14 }}>
          {message.text}
        </InlineAlert>
      )}
    </div>
  );
}
