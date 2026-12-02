import { Eye, ArrowLeft } from "lucide-react";
import { useApp } from "../../context/AppContext";
import "../../index.css";

export default function Create_Signup_Visitor() {
  const { setScreen, enterViewerMode } = useApp();

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#f0f4f8",
        padding: 24,
      }}
    >
      <div
        style={{
          maxWidth: 440,
          width: "100%",
          background: "#fff",
          borderRadius: 14,
          border: "1px solid #e2e8f0",
          padding: 32,
          boxShadow: "0 4px 20px rgba(15, 23, 42, 0.06)",
        }}
      >
        <div
          style={{
            width: 42,
            height: 42,
            borderRadius: 10,
            background: "#eff6ff",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            marginBottom: 16,
          }}
        >
          <Eye size={20} color="#2563eb" />
        </div>

        <h2 style={{ fontSize: 20, fontWeight: 700, color: "#0f172a", marginBottom: 8 }}>
          Public Viewer Access Enabled
        </h2>
        <p style={{ fontSize: 13.5, color: "#475569", lineHeight: 1.6, marginBottom: 22 }}>
          Guest account registration is no longer required. Public users can inspect
          Cabuyao tax revenue forecasts, district performance, spatial heatmaps, and
          fiscal reports directly in <strong>passwordless, read-only Viewer mode</strong>.
        </p>

        <button
          type="button"
          className="btn-primary"
          onClick={enterViewerMode}
          style={{ width: "100%", justifyContent: "center", padding: 11 }}
        >
          Enter Read-Only Viewer Portal →
        </button>

        <button
          type="button"
          onClick={() => setScreen("login")}
          style={{
            width: "100%",
            marginTop: 10,
            padding: 10,
            borderRadius: 8,
            border: "1px solid #cbd5e1",
            background: "#fff",
            color: "#334155",
            fontSize: 13,
            fontWeight: 500,
            cursor: "pointer",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
          }}
        >
          <ArrowLeft size={14} />
          Back to Sign In
        </button>
      </div>
    </div>
  );
}