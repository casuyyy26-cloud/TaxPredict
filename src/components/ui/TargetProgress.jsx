import { Target } from "lucide-react";
import { formatPeso, formatPesoCompact } from "../../utils/format";
import { normalizeBarangay } from "../../utils/barangay";

// Targets are stored per year and scope: "CITY" or a barangay key.
export const CITY_SCOPE = "CITY";
export const targetScope = (barangay) => normalizeBarangay(barangay).toUpperCase();
export function findTarget(targets, year, scope) {
  const t = (targets || []).find((x) => String(x.year) === String(year) && x.scope === scope);
  return t ? Number(t.amount) : null;
}

// Progress toward a yearly collection target.
//   collected: collected so far in that year; quarters: quarters with data (0-4)
export default function TargetProgress({ year, target, collected, quarters, title = "Collection Target", onEdit, editLabel = "Set target" }) {
  if (!target) {
    if (!onEdit) return null;
    return (
      <div className="tp-target tp-target-empty">
        <Target size={18} aria-hidden="true" />
        <div style={{ flex: 1 }}>
          <div className="tp-target-title">{title} — {year}</div>
          <div className="tp-target-sub">No target set for {year}. Set one to track progress here and on barangay profiles.</div>
        </div>
        <button type="button" className="btn-primary btn-sm" onClick={onEdit}>
          {editLabel}
        </button>
      </div>
    );
  }

  const pct = target > 0 ? (collected / target) * 100 : 0;
  // Where the city should be if collections were spread evenly over the year.
  const pace = quarters > 0 ? (quarters / 4) * 100 : 0;
  const status = pct >= 100 ? "reached" : quarters > 0 && pct >= pace * 0.95 ? "on" : "behind";
  const STATUS = {
    reached: { cls: "badge-green", text: "Target reached" },
    on: { cls: "badge-blue", text: "On pace" },
    behind: { cls: "badge-amber", text: "Behind pace" },
  }[status];

  return (
    <div className="tp-target">
      <Target size={18} aria-hidden="true" />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div className="tp-target-title">{title} — {year}</div>
          <span className={`badge ${STATUS.cls}`}>{STATUS.text}</span>
          {onEdit && (
            <button type="button" className="btn-sm" onClick={onEdit} style={{ marginLeft: "auto" }}>
              {editLabel}
            </button>
          )}
        </div>
        <div className="tp-target-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(pct, 100))}>
          <div className={`tp-target-fill ${status}`} style={{ width: `${Math.min(pct, 100)}%` }} />
          {quarters > 0 && quarters < 4 && <div className="tp-target-pace" style={{ left: `${pace}%` }} title={`Even pace after ${quarters} quarter${quarters === 1 ? "" : "s"}`} />}
        </div>
        <div className="tp-target-sub">
          <span title={formatPeso(collected)}>{formatPesoCompact(collected)}</span> collected of{" "}
          <span title={formatPeso(target)}>{formatPesoCompact(target)}</span> ({pct.toFixed(1)}%)
          {pct < 100 && <> · {formatPesoCompact(target - collected)} to go</>}
          {quarters > 0 && quarters < 4 && <> · {quarters} of 4 quarters on record</>}
        </div>
      </div>
    </div>
  );
}
