import { useMemo } from "react";
import { Link, useLocation } from "react-router-dom";
import { TrendingDown, AlertTriangle, ChevronRight } from "lucide-react";
import CollapsibleCard from "../../components/ui/CollapsibleCard";
import { barangayPath } from "../../hooks/useOpenBarangay";
import { displayBarangay, normalizeBarangay } from "../../utils/barangay";
import { formatPesoCompact, formatPeso } from "../../utils/format";

const DROP_PCT = 15; // collections down at least this much
const GAP_RISE_PCT = 25; // tax gap up at least this much...
const GAP_RISE_MIN = 50000; // ...and by at least this many pesos

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

// The period to compare with: the quarter before, or the year before for a full year.
export function previousPeriod(year, quarter) {
  if (quarter === "SUMMARY") return { year: Number(year) - 1, quarter: "SUMMARY", label: String(Number(year) - 1) };
  const q = Number(String(quarter).slice(1));
  return q === 1
    ? { year: Number(year) - 1, quarter: "Q4", label: `Q4 ${Number(year) - 1}` }
    : { year: Number(year), quarter: `Q${q - 1}`, label: `Q${q - 1} ${year}` };
}

function byBarangay(rows, year, quarter) {
  const map = {};
  rows.forEach((r) => {
    if (Number(r.year) !== Number(year)) return;
    if (quarter !== "SUMMARY" && String(r.quarter).toUpperCase() !== quarter) return;
    const k = normalizeBarangay(r.barangay);
    const g = (map[k] = map[k] || { name: r.barangay, collected: 0, gap: 0 });
    g.collected += num(r.actual_collected);
    g.gap += num(r.actual_tax_gap);
  });
  return map;
}

// Barangays whose collections fell or whose tax gap grew sharply since the
// previous period, so problems surface without reading every chart.
export default function NeedsAttention({ predictions, year, quarter }) {
  const location = useLocation();
  const prev = previousPeriod(year, quarter);
  const periodText = quarter === "SUMMARY" ? String(year) : `${quarter} ${year}`;

  const items = useMemo(() => {
    const now = byBarangay(predictions, year, quarter);
    const before = byBarangay(predictions, prev.year, prev.quarter);
    const out = [];
    Object.entries(now).forEach(([k, g]) => {
      const b = before[k];
      if (!b) return;
      if (b.collected > 0) {
        const change = ((g.collected - b.collected) / b.collected) * 100;
        if (change <= -DROP_PCT) {
          out.push({ key: `${k}-drop`, kind: "danger", name: g.name, severity: -change,
            text: `Collections down ${Math.abs(change).toFixed(0)}%`,
            detail: `${formatPesoCompact(b.collected)} → ${formatPesoCompact(g.collected)}`,
            title: `${formatPeso(b.collected)} in ${prev.label}, ${formatPeso(g.collected)} in ${periodText}` });
        }
      }
      const rise = g.gap - b.gap;
      if (rise >= GAP_RISE_MIN && (b.gap <= 0 || (rise / b.gap) * 100 >= GAP_RISE_PCT)) {
        const pct = b.gap > 0 ? (rise / b.gap) * 100 : null;
        out.push({ key: `${k}-gap`, kind: "warning", name: g.name, severity: pct ?? 100,
          text: pct === null ? "New tax gap" : `Tax gap up ${pct.toFixed(0)}%`,
          detail: `${formatPesoCompact(b.gap)} → ${formatPesoCompact(g.gap)}`,
          title: `${formatPeso(b.gap)} in ${prev.label}, ${formatPeso(g.gap)} in ${periodText}` });
      }
    });
    return out.sort((a, b) => b.severity - a.severity);
  }, [predictions, year, quarter, prev.year, prev.quarter, prev.label, periodText]);

  const hasPrevious = predictions.some(
    (r) => Number(r.year) === prev.year && (prev.quarter === "SUMMARY" || String(r.quarter).toUpperCase() === prev.quarter)
  );
  if (!hasPrevious) return null;

  return (
    <CollapsibleCard
      key={periodText}
      kind="list"
      defaultOpen={items.length > 0}
      title={items.length ? `Needs Attention (${items.length})` : "Needs Attention"}
      subtitle={
        items.length
          ? `Barangays with a sharp change since ${prev.label}: collections down ${DROP_PCT}%+ or tax gap up ${GAP_RISE_PCT}%+`
          : `No barangay had a sharp drop in collections or rise in tax gap since ${prev.label}`
      }
    >
      {items.length === 0 ? (
        <div style={{ color: "var(--tp-muted)", fontSize: 13 }}>Nothing to flag for {periodText}.</div>
      ) : (
        <div className="tp-alert-list">
          {items.map((it) => (
            <Link key={it.key} to={{ pathname: barangayPath(it.name), search: location.search }} className={`tp-alert-item ${it.kind}`} title={it.title}>
              <span className="tp-alert-icon">{it.kind === "danger" ? <TrendingDown size={16} /> : <AlertTriangle size={16} />}</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <strong style={{ color: "var(--tp-text)" }}>{displayBarangay(it.name)}</strong> — {it.text}
                <span style={{ color: "var(--tp-muted)" }}> · {it.detail} vs {prev.label}</span>
              </span>
              <ChevronRight size={16} color="var(--tp-faint)" />
            </Link>
          ))}
        </div>
      )}
    </CollapsibleCard>
  );
}
