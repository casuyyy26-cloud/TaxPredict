import { useEffect, useMemo, useState } from "react";
import Modal from "../../components/ui/Modal";
import { useFeedback } from "../../components/ui/Feedback";
import { API_URL, authHeaders } from "../../context/AppContext";
import { CITY_SCOPE, targetScope, findTarget } from "../../components/ui/TargetProgress";
import { displayBarangay } from "../../utils/barangay";
import { formatPeso } from "../../utils/format";

const toInput = (v) => (v ? String(Math.round(v)) : "");
const parse = (s) => Number(String(s).replace(/[₱,\s]/g, "")) || 0;

// Head of Office: set the yearly collection goal for the city and, if wanted,
// for individual barangays. Last year's collections are shown for reference.
export default function TargetEditorModal({ open, onClose, year, targets, barangays, lastYear, onSaved }) {
  const { toast } = useFeedback();
  const [city, setCity] = useState("");
  const [perBrgy, setPerBrgy] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCity(toInput(findTarget(targets, year, CITY_SCOPE)));
    const m = {};
    barangays.forEach((b) => {
      m[targetScope(b)] = toInput(findTarget(targets, year, targetScope(b)));
    });
    setPerBrgy(m);
  }, [open, targets, year, barangays]);

  const sorted = useMemo(() => [...barangays].sort((a, b) => a.localeCompare(b)), [barangays]);
  const barangaySum = Object.values(perBrgy).reduce((t, v) => t + parse(v), 0);

  async function save() {
    const body = { [CITY_SCOPE]: parse(city) };
    Object.entries(perBrgy).forEach(([k, v]) => {
      body[k] = parse(v);
    });
    if (Object.values(body).some((v) => v < 0)) {
      toast.error("Targets can't be negative.");
      return;
    }
    if (Object.values(body).some((v) => v > 1e12)) {
      toast.error("A target is too large. Check the number of digits.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`${API_URL}/api/targets`, {
        method: "PUT",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ year: Number(year), targets: body }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "The targets could not be saved.");
      toast.success(data.message || "Targets saved.");
      onSaved?.();
      onClose();
    } catch (err) {
      toast.error(err instanceof TypeError ? "Could not reach the server. The targets were not saved." : err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Collection Targets — ${year}`}
      subtitle="Leave a field empty to have no target. Barangay targets are optional."
      size="md"
      footer={
        <>
          <button type="button" onClick={onClose}>Cancel</button>
          <button type="button" className="btn-primary" onClick={save} disabled={saving}>
            {saving ? "Saving…" : "Save targets"}
          </button>
        </>
      }
    >
      <label style={{ display: "block", fontWeight: 700, fontSize: 13, marginBottom: 6 }} htmlFor="target-city">
        Whole city (₱)
      </label>
      <input id="target-city" type="text" inputMode="numeric" value={city} onChange={(e) => setCity(e.target.value)} placeholder="e.g. 300000000" />
      {lastYear.CITY > 0 && (
        <div style={{ fontSize: 12, color: "var(--tp-muted)", marginTop: 4 }}>
          Collected in {Number(year) - 1}: {formatPeso(lastYear.CITY)}
        </div>
      )}

      <div className="section-title" style={{ fontSize: 13, marginTop: 20 }}>By barangay (optional)</div>
      {barangaySum > 0 && (
        <div style={{ fontSize: 12, color: "var(--tp-muted)", marginBottom: 8 }}>
          Barangay targets add up to {formatPeso(barangaySum)}
          {parse(city) > 0 && ` (${((barangaySum / parse(city)) * 100).toFixed(0)}% of the city target)`}.
        </div>
      )}
      <div style={{ maxHeight: 320, overflowY: "auto", border: "1px solid var(--tp-border)", borderRadius: 8 }}>
        <table>
          <thead>
            <tr>
              <th>Barangay</th>
              <th className="tp-num">Collected {Number(year) - 1}</th>
              <th className="tp-num">Target (₱)</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((b) => {
              const k = targetScope(b);
              return (
                <tr key={k}>
                  <td style={{ fontWeight: 600 }}>{displayBarangay(b)}</td>
                  <td className="tp-num">{lastYear[k] ? formatPeso(lastYear[k]) : "—"}</td>
                  <td className="tp-num" style={{ width: 170 }}>
                    <input
                      type="text"
                      inputMode="numeric"
                      aria-label={`Target for ${displayBarangay(b)}`}
                      value={perBrgy[k] ?? ""}
                      onChange={(e) => setPerBrgy((m) => ({ ...m, [k]: e.target.value }))}
                      style={{ padding: "4px 8px", textAlign: "right" }}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}
