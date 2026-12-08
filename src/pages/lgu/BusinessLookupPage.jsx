import { useMemo } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, Building2 } from "lucide-react";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts";

import { useApp } from "../../context/AppContext";
import { useTheme } from "../../context/ThemeContext";
import { usePredictions, useBusinesses, useApiData } from "../../data/api";
import { displayBarangay } from "../../utils/barangay";
import { formatPeso, formatPesoCompact, formatCount } from "../../utils/format";
import StatCard from "../../components/ui/StatCard";
import DataTable from "../../components/ui/DataTable";
import CollapsibleCard from "../../components/ui/CollapsibleCard";
import { SkeletonPage } from "../../components/ui/Skeleton";
import { InlineAlert } from "../../components/ui/Feedback";
import { INSPECTION_STATUS, inspectionKey } from "./InspectionsPage";

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const QUARTER_ORDER = { Q1: 1, Q2: 2, Q3: 3, Q4: 4 };
const periodSort = (r) => num(r.year) * 10 + (QUARTER_ORDER[String(r.quarter).toUpperCase()] || 0);
const recordKey = (r) => `${r.business_id}|${r.year}|${String(r.quarter).toUpperCase()}`;

// compliance_status holds the permit type: RENEW or NEW.
const PERMIT_BADGE = { RENEW: "badge-green", NEW: "badge-blue" };

// Look up one business: every quarter on record, what it owed and paid,
// the ML forecast and any field inspection results.
export default function BusinessLookupPage({ businessId }) {
  const { canAccessPage } = useApp();
  const { isDark } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const businesses = useBusinesses();
  const predictions = usePredictions();
  const inspections = useApiData(canAccessPage("inspections") ? "/api/inspections" : null);

  // One row per business for the search list.
  const directory = useMemo(() => {
    const map = {};
    businesses.rows.forEach((r) => {
      const id = String(r.business_id);
      const d = (map[id] = map[id] || { business_id: id, records: 0, due: 0, paid: 0, latest: null });
      d.records += 1;
      d.due += num(r.official_tax_due);
      d.paid += num(r.tax_paid);
      if (!d.latest || periodSort(r) > periodSort(d.latest)) d.latest = r;
    });
    return Object.values(map).map((d) => ({
      ...d,
      barangay: d.latest?.barangay || "",
      business_category: d.latest?.business_category || "",
      business_size: d.latest?.business_size || "",
      compliance_status: d.latest?.compliance_status || "",
      gap: Math.max(0, d.due - d.paid),
    }));
  }, [businesses.rows]);

  const loading = (businesses.loading && !businesses.data) || (predictions.loading && !predictions.data);
  const error = businesses.error || predictions.error;

  if (loading) return <SkeletonPage cards={4} rows={8} />;

  if (!businessId) {
    return (
      <div>
        {error && (
          <InlineAlert type="error" style={{ marginBottom: 16 }}>
            {error}
          </InlineAlert>
        )}
        <div className="card">
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
            <Building2 size={18} color="var(--tp-accent-text)" />
            <div className="section-title" style={{ margin: 0 }}>Find a Business</div>
          </div>
          <div style={{ fontSize: 12.5, color: "var(--tp-muted)", marginBottom: 14 }}>
            {formatCount(directory.length)} businesses on record. Search by ID, barangay or category, then open one to see
            its full history.
          </div>
          <DataTable
            rows={directory}
            rowKey="business_id"
            searchKeys={["business_id", "barangay", "business_category", "business_size"]}
            searchPlaceholder="Search business ID, barangay, category…"
            defaultSort={{ key: "gap", dir: "desc" }}
            onRowClick={(r) => navigate({ pathname: `/business/${encodeURIComponent(r.business_id)}`, search: location.search })}
            rowTitle={(r) => `Open ${r.business_id}`}
            emptyText="No business matches your search."
            columns={[
              { key: "business_id", label: "Business ID", bold: true },
              { key: "barangay", label: "Barangay", render: (r) => displayBarangay(r.barangay) },
              { key: "business_category", label: "Category" },
              { key: "business_size", label: "Size" },
              { key: "records", label: "Quarters", num: true },
              { key: "due", label: "Total Due", num: true, render: (r) => formatPeso(r.due) },
              { key: "paid", label: "Total Paid", num: true, render: (r) => formatPeso(r.paid) },
              {
                key: "gap",
                label: "Unpaid",
                num: true,
                render: (r) => formatPeso(r.gap),
                style: (r) => (r.gap > 0 ? { color: "var(--tp-danger-text)", fontWeight: 600 } : undefined),
              },
              {
                key: "compliance_status",
                label: "Permit",
                render: (r) => <ComplianceBadge status={r.compliance_status} />,
              },
            ]}
          />
        </div>
      </div>
    );
  }

  return (
    <BusinessDetail
      businessId={businessId}
      businessRows={businesses.rows}
      predictionRows={predictions.rows}
      inspectionRows={inspections.data?.inspections || []}
      showInspections={canAccessPage("inspections")}
      error={error}
      isDark={isDark}
      onBack={() => navigate({ pathname: "/lookup", search: location.search })}
      barangayLink={(b) => ({ pathname: `/barangay/${encodeURIComponent(b)}`, search: location.search })}
    />
  );
}

function ComplianceBadge({ status }) {
  if (!status) return "—";
  const s = String(status).toUpperCase();
  return <span className={`badge ${PERMIT_BADGE[s] || "badge-gray"}`}>{s === "RENEW" ? "Renewal" : s === "NEW" ? "New" : s}</span>;
}

function BusinessDetail({ businessId, businessRows, predictionRows, inspectionRows, showInspections, error, isDark, onBack, barangayLink }) {
  const id = String(businessId);

  const history = useMemo(() => {
    const preds = {};
    predictionRows.forEach((p) => {
      if (String(p.business_id) === id) preds[recordKey(p)] = p;
    });
    const insp = {};
    inspectionRows.forEach((i) => {
      if (String(i.business_id) === id) insp[inspectionKey(i)] = i;
    });
    return businessRows
      .filter((r) => String(r.business_id) === id)
      .map((r) => {
        const k = recordKey(r);
        const p = preds[k];
        const due = num(r.official_tax_due);
        const paid = num(r.tax_paid);
        return {
          ...r,
          key: k,
          period: `${r.quarter} ${r.year}`,
          due,
          paid,
          unpaid: Math.max(0, due - paid),
          forecast: p ? num(p.forecasted_revenue) : null,
          gap: p ? num(p.actual_tax_gap) : null,
          inspection: insp[k] || null,
        };
      })
      .sort((a, b) => periodSort(a) - periodSort(b));
  }, [businessRows, predictionRows, inspectionRows, id]);

  if (history.length === 0) {
    return (
      <div>
        <button type="button" onClick={onBack} style={{ display: "inline-flex", gap: 6, alignItems: "center", marginBottom: 16 }}>
          <ArrowLeft size={15} /> All businesses
        </button>
        <InlineAlert type={error ? "error" : "info"}>{error || `No records found for business ${id}.`}</InlineAlert>
      </div>
    );
  }

  const latest = history[history.length - 1];
  const t = history.reduce(
    (acc, r) => {
      acc.due += r.due;
      acc.paid += r.paid;
      acc.unpaid += r.unpaid;
      if (r.unpaid <= 0) acc.paidOnTime += 1;
      return acc;
    },
    { due: 0, paid: 0, unpaid: 0, paidOnTime: 0 }
  );
  const rate = t.due > 0 ? (t.paid / t.due) * 100 : null;
  const chart = history.map((r) => ({
    period: r.period,
    "Tax Due": r.due,
    Paid: r.paid,
    ...(r.forecast !== null ? { Forecast: r.forecast } : {}),
  }));
  const grid = isDark ? "#334155" : "#e5e7eb";
  const axis = { fontSize: 12, fill: isDark ? "#94a3b8" : "#64748b" };

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 18 }}>
        <button type="button" onClick={onBack} style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
          <ArrowLeft size={15} /> All businesses
        </button>
        <div style={{ fontSize: 13, color: "var(--tp-muted)" }}>
          <strong style={{ color: "var(--tp-text)", fontSize: 15 }}>{id}</strong> ·{" "}
          <Link to={barangayLink(latest.barangay)}>{displayBarangay(latest.barangay)}</Link> · {latest.business_category} ·{" "}
          {latest.business_size} · <ComplianceBadge status={latest.compliance_status} />
        </div>
      </div>

      <div className="grid-4" style={{ marginBottom: 20 }}>
        <StatCard tone="blue" label="Total Tax Due" value={formatPesoCompact(t.due)} valueTitle={formatPeso(t.due)} hint={`${history.length} quarter${history.length === 1 ? "" : "s"} on record`} />
        <StatCard tone="green" label="Total Paid" value={formatPesoCompact(t.paid)} valueTitle={formatPeso(t.paid)} hint={rate === null ? "No tax due on record" : `${rate.toFixed(1)}% of what was due`} />
        <StatCard tone="red" label="Unpaid" value={formatPesoCompact(t.unpaid)} valueTitle={formatPeso(t.unpaid)} hint="Tax due minus tax paid, all quarters" />
        <StatCard tone="teal" label="Quarters Fully Paid" value={`${t.paidOnTime}/${history.length}`} hint="Quarters with nothing left unpaid" />
      </div>

      <CollapsibleCard title={`Payment History — ${id}`} subtitle="Tax due, amount paid and ML forecast for each quarter">
        <ResponsiveContainer width="100%" height={260}>
          <LineChart data={chart}>
            <CartesianGrid strokeDasharray="3 3" stroke={grid} />
            <XAxis dataKey="period" tick={axis} stroke={grid} />
            <YAxis tick={axis} stroke={grid} tickFormatter={(v) => formatPesoCompact(v)} width={70} />
            <Tooltip
              formatter={(v, n) => [formatPeso(v), n]}
              contentStyle={{ background: "var(--tp-input)", border: "1px solid var(--tp-border-input)", fontSize: 13 }}
              labelStyle={{ fontWeight: 700, color: "var(--tp-text)" }}
            />
            <Legend />
            <Line type="monotone" dataKey="Tax Due" stroke={isDark ? "#fbbf24" : "#d97706"} strokeWidth={2} dot={{ r: 3 }} />
            <Line type="monotone" dataKey="Paid" stroke={isDark ? "#4ade80" : "#16a34a"} strokeWidth={2.5} dot={{ r: 3 }} />
            <Line type="monotone" dataKey="Forecast" stroke={isDark ? "#60a5fa" : "#2563eb"} strokeWidth={2} strokeDasharray="6 4" dot={{ r: 3 }} connectNulls />
          </LineChart>
        </ResponsiveContainer>
      </CollapsibleCard>

      <CollapsibleCard kind="table" defaultOpen title="Quarter by Quarter" subtitle="Every record for this business, latest first">
        <DataTable
          rows={history}
          rowKey="key"
          defaultSort={{ key: "period", dir: "desc" }}
          columns={[
            { key: "period", label: "Period", bold: true, sortValue: periodSort },
            { key: "due", label: "Tax Due", num: true, render: (r) => formatPeso(r.due) },
            { key: "paid", label: "Paid", num: true, render: (r) => formatPeso(r.paid) },
            {
              key: "unpaid",
              label: "Unpaid",
              num: true,
              render: (r) => formatPeso(r.unpaid),
              style: (r) => (r.unpaid > 0 ? { color: "var(--tp-danger-text)", fontWeight: 600 } : undefined),
            },
            { key: "forecast", label: "ML Forecast", num: true, sortValue: (r) => r.forecast ?? -1, render: (r) => (r.forecast === null ? "—" : formatPeso(r.forecast)) },
            { key: "compliance_status", label: "Permit", render: (r) => <ComplianceBadge status={r.compliance_status} /> },
            ...(showInspections
              ? [
                  {
                    key: "inspection",
                    label: "Inspection",
                    sortValue: (r) => r.inspection?.status || "",
                    render: (r) => {
                      if (!r.inspection) return "—";
                      const s = INSPECTION_STATUS[r.inspection.status] || INSPECTION_STATUS.NOT_VISITED;
                      return (
                        <span className={`badge ${s.badge}`} title={r.inspection.notes || ""}>
                          {s.label}
                        </span>
                      );
                    },
                  },
                ]
              : []),
          ]}
        />
      </CollapsibleCard>
    </div>
  );
}
