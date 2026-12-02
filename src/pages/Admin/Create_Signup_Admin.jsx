import { useState } from "react";
import { useApp } from "../../context/AppContext";
import "../../index.css";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

export default function HeadOfOfficeCreatePersonnel({ embedded = false }) {
  const { setScreen } = useApp();

  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
    pages: [],
  });
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  const availablePages = [
    "Analytics",
    "Districts",
    "Ingestion",
    "Heatmap",
    "Reports",
  ];

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const togglePage = (page) => {
    setForm((prev) => ({
      ...prev,
      pages: prev.pages.includes(page)
        ? prev.pages.filter((p) => p !== page)
        : [...prev.pages, page],
    }));
  };

  const handleCreate = async () => {
    setMessage("");

    if (!form.name || !form.email || !form.password || !form.confirmPassword) {
      setMessage("❌ Please fill in all required fields.");
      return;
    }
    if (form.password !== form.confirmPassword) {
      setMessage("❌ Passwords do not match.");
      return;
    }
    if (form.pages.length === 0) {
      setMessage("❌ Please select at least one page.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/users`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: form.name.trim(),
          email: form.email.trim(),
          username: form.email.trim(),
          password: form.password,
          pages: form.pages,
        }),
      });

      const data = await res.json();
      if (!res.ok || data.status !== "success") {
        throw new Error(data.message || "Failed to create Personnel account.");
      }

      setMessage(
        `✅ Personnel account "${form.name}" created with access to: ${form.pages.join(", ")}`
      );
      setForm({
        name: "",
        email: "",
        password: "",
        confirmPassword: "",
        pages: [],
      });

      if (!embedded) {
        setTimeout(() => setScreen("head_of_office"), 1500);
      }
    } catch (err) {
      setMessage(`❌ ${err.message || "Error creating Personnel account."}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="admin-container">
      <div className="admin-card">
        <h2 className="admin-title">Create Personnel Account</h2>
        <p style={{ fontSize: 13, color: "#64748b", marginBottom: 16 }}>
          Head of Office provisioning for BPLO Personnel accounts.
        </p>

        {["name", "email", "password", "confirmPassword"].map((field) => (
          <div key={field} className="form-group">
            <label className="form-label">
              {field === "name"
                ? "Full Name"
                : field === "email"
                ? "Email / Username"
                : field === "password"
                ? "Password"
                : "Confirm Password"}
            </label>
            <input
              type={field.includes("password") ? "password" : "text"}
              name={field}
              placeholder={`Enter ${
                field === "confirmPassword" ? "confirm password" : field
              }`}
              value={form[field]}
              onChange={handleChange}
              className="form-input"
            />
          </div>
        ))}

        <div className="form-group">
          <label className="form-label">Allowed Pages</label>
          <div className="page-options">
            {availablePages.map((page) => (
              <label key={page} className="page-checkbox">
                <input
                  type="checkbox"
                  checked={form.pages.includes(page)}
                  onChange={() => togglePage(page)}
                />
                {page}
              </label>
            ))}
          </div>
        </div>

        <button
          onClick={handleCreate}
          disabled={loading}
          className={`admin-button ${loading ? "loading" : ""}`}
        >
          {loading ? "Creating account..." : "Create Personnel Account"}
        </button>

        {!embedded && (
          <button
            type="button"
            onClick={() => setScreen("head_of_office")}
            className="back-button"
            style={{ marginTop: "12px" }}
          >
            ⬅ Back to Head of Office Portal
          </button>
        )}

        {message && (
          <div
            className={`admin-message ${
              message.includes("✅") ? "success" : "error"
            }`}
          >
            {message}
          </div>
        )}
      </div>
    </div>
  );
}