import { useMemo } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { ArrowLeft, Map as MapIcon } from "lucide-react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";

import { useApp } from "../../context/AppContext";
import { useTheme } from "../../context/ThemeContext";
import { usePredictions, useApiData, yearsOf } from "../../data/api";
import TargetProgress, { targetScope, findTarget } from "../../components/ui/TargetProgress";
import { usePeriod, matchesPeriod, periodLabel } from "../../hooks/usePeriod";
import { normalizeBarangay, displayBarangay } from "../../utils/barangay";
import { formatPeso, formatPesoCompact, formatPercent, formatCount } from "../../utils/format";
import StatCard from "../../components/ui/StatCard";
import PeriodFilter from "../../components/ui/PeriodFilter";
import DataTable from "../../components/ui/DataTable";
import CollapsibleCard from "../../components/ui/CollapsibleCard";
import { SkeletonPage } from "../../components/ui/Skeleton";
import { InlineAlert } from "../../components/ui/Feedback";

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

function totals(rows) {
  const t = { forecast: 0, due: 0, actual: 0, gap: 0, count: rows.length };
  rows.forEach((r) => {
    t.forecast += num(r.forecasted_revenue);
    t.due += num(r.tax_due);
    t.actual += num(r.actual_collected);
    t.gap += num(r.actual_tax_gap);
  });
  // Collection rate = collected / tax due (assessment), as in the paper.
  t.rate = t.due > 0 ? (t.actual / t.due) * 100 : null;
  return t;
}

function groupBy(rows, keyFn) {
  const groups = {};
  rows.forEach((r) => {
    const key = keyFn(r);
    (groups[key] = groups[key] || []).push(r);
  });
  return Object.entries(groups).map(([key, list]) => ({ key, ...totals(list) }));
}

// One barangay's numbers in one place: totals, trend over time, business
// sizes and categories, and the records with the largest tax gap.
export default function BarangayProfilePage({ name }) {
  const { isViewer, canAccessPage } = useApp();
  const { isDark } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const { rows: predictions, loading, error } = usePredictions();
  const period = usePeriod();

  const key = normalizeBarangay(name);
  const title = displayBarangay(name);

  const all = useMemo(
    () => predictions.filter((r) => normalizeBarangay(r.barangay) === key),
    [predictions, key]
  );
  const years = useMemo(() => yearsOf(all), [all]);
  const current = useMemo(
    () => all.filter((r) => matchesPeriod(r, period.year, period.quarter)),
    [all, period.year, period.quarter]
  );
  const t = useMemo(() => totals(current), [current]);

  // This barangay's yearly target, if the Head of Office set one.
  const targetsRes = useApiData("/api/targets");
  const target = period.year === "ALL" ? null : findTarget(targetsRes.data?.targets, period.year, targetScope(name));
  const yearRows = useMemo(
    () => (period.year === "ALL" ? [] : all.filter((r) => String(r.year) === String(period.year))),
    [all, period.year]
  );

  // Same period one year earlier (only when a single year is chosen).
  const previous = useMemo(() => {
    if (period.year === "ALL") return null;
    const prevYear = String(Number(period.year) - 1);
    const rows = all.filter((r) => matchesPeriod(r, prevYear, period.quarter));
    return rows.length ? { ...totals(rows), label: `vs ${periodLabel(prevYear, period.quarter)}` } : { label: `vs ${periodLabel(prevYear, period.quarter)}` };
  }, [all, period.year, period.quarter]);
  const change = (now, field) =>
    previous && previous[field] > 0 ? ((now - previous[field]) / previous[field]) * 100 : null;

  // Rank among all barangays by tax gap, for the selected period.
  const rank = useMemo(() => {
    const byBrgy = groupBy(
      predictions.filter((r) => matchesPeriod(r, period.year, period.quarter)),
      (r) => normalizeBarangay(r.barangay)
    ).sort((a, b) => b.gap - a.gap);
    const index = byBrgy.findIndex((g) => g.key === key);
    return index >= 0 ? { position: index + 1, of: byBrgy.length } : null;
  }, [predictions, period.year, period.quarter, key]);

  const trend = useMemo(
    () =>
      groupBy(all, (r) => `${r.year}-${String(r.quarter).toUpperCase()}`)
        .sort((a, b) => a.key.localeCompare(b.key))
        .map((g) => {
          const [y, q] = g.key.split("-");
          return { period: `${q} ${y}`, Actual: g.actual, Forecast: g.forecast, "Tax Gap": g.gap };
        }),
    [all]
  );

  const bySize = useMemo(() => groupBy(current, (r) => String(r.business_size || "Unknown").toUpperCase()), [current]);
  const byCategory = useMemo(
    () => groupBy(current, (r) => String(r.business_category || "Unknown").toUpperCase()),
    [current]
  );
  const topGaps = useMemo(
    () =>
      current
        .filter((r) => num(r.actual_tax_gap) > 0)
        .sort((a, b) => num(b.actual_tax_gap) - num(a.actual_tax_gap))
        .slice(0, 50),
    [current]
  );

  const label = periodLabel(period.year, period.quarter);
  const axis = { fill: isDark ? "#dbdee1" : "#334155", fontSize: 12 };
  const grid = isDark ? "#3f4147" : "#e2e8f0";

  const groupColumns = (first) => [
    { key: "key", label: first, bold: true },
    { key: "count", label: "Records", num: true, render: (r) => formatCount(r.count) },
    { key: "forecast", label: "Forecast", num: true, render: (r) => formatPeso(r.forecast) },
    { key: "due", label: "Tax Due", num: true, render: (r) => formatPeso(r.due) },
    { key: "actual", label: "Collected", num: true, render: (r) => formatPeso(r.actual) },
    { key: "gap", label: "Tax Gap", num: true, render: (r) => formatPeso(r.gap) },
    { key: "rate", label: "Collection Rate", num: true, render: (r) => (r.rate === null ? "—" : formatPercent(r.rate)) },
  ];

  const back = () => {
    if (location.key !== "default") navigate(-1);
    else navigate({ pathname: "/analytics", search: location.search });
  };

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 16 }}>
        <button type="button" onClick={back}>
          <ArrowLeft size={15} /> Back
        </button>
        {canAccessPage("heatmap") && (
          <button
            type="button"
            onClick={() =>
              navigate({ pathname: "/heatmap", search: `?${new URLSearchParams({ ...Object.fromEntries(new URLSearchParams(location.search)), focus: title })}` })
            }
          >
            <MapIcon size={15} /> Show on map
          </button>
        )}
        {rank && (
          <span className="badge badge-gray" style={{ marginLeft: "auto" }}>
            #{rank.position} of {rank.of} barangays by tax gap · {label}
          </span>
        )}
      </div>

      <PeriodFilter
        years={years}
        year={period.year}
        quarter={period.quarter}
        onYear={period.setYear}
        onQuarter={period.setQuarter}
      />

      {error && <InlineAlert type="error" style={{ marginBottom: 16 }}>{error}</InlineAlert>}

      {loading ? (
        <SkeletonPage cards={4} rows={6} />
      ) : all.length === 0 ? (
        <InlineAlert type="info">
          There is no prediction data for {title} yet. Upload business records and generate predictions on the
          Data Ingestion page.
        </InlineAlert>
      ) : (
        <>
          {target && (
            <TargetProgress
              year={period.year}
              target={target}
              collected={totals(yearRows).actual}
              quarters={new Set(yearRows.map((r) => String(r.quarter).toUpperCase())).size}
              title={`${title} Collection Target`}
            />
          )}

          <div className="grid-4" style={{ marginBottom: 20 }}>
            <StatCard
              tone="green"
              label="Actual Collected"
              value={formatPesoCompact(t.actual)}
              valueTitle={formatPeso(t.actual)}
              hint={`Business tax collected in ${title}, ${label}`}
              trend={previous ? { change: change(t.actual, "actual"), goodWhenUp: true, label: previous.label } : undefined}
            />
            <StatCard
              tone="blue"
              label="Forecast"
              value={formatPesoCompact(t.forecast)}
              valueTitle={formatPeso(t.forecast)}
              hint="Expected business tax from the forecast"
              trend={previous ? { change: change(t.forecast, "forecast"), goodWhenUp: true, label: previous.label } : undefined}
            />
            <StatCard
              tone="red"
              label="Tax Gap"
              value={formatPesoCompact(t.gap)}
              valueTitle={formatPeso(t.gap)}
              hint="Tax due minus actual collections"
              trend={previous ? { change: change(t.gap, "gap"), goodWhenUp: false, label: previous.label } : undefined}
            />
            <StatCard
              tone="teal"
              label="Collection Rate"
              value={t.rate === null ? "—" : formatPercent(t.rate)}
              hint={`${formatCount(t.count)} prediction records`}
            />
          </div>

          <CollapsibleCard
            title={`Revenue Over Time — ${title}`}
            subtitle="Actual, forecast and tax gap for every period on record"
          >
            <ResponsiveContainer width="100%" height={280}>
              <LineChart data={trend}>
                <CartesianGrid strokeDasharray="3 3" stroke={grid} />
                <XAxis dataKey="period" tick={axis} stroke={grid} />
                <YAxis tick={axis} stroke={grid} tickFormatter={(v) => formatPesoCompact(v)} width={70} />
                <Tooltip
                  formatter={(v, n) => [formatPeso(v), n]}
                  contentStyle={{ background: "var(--tp-input)", border: "1px solid var(--tp-border-input)", fontSize: 13 }}
                  labelStyle={{ fontWeight: 700, color: "var(--tp-text)" }}
                />
                <Legend />
                <Line type="monotone" dataKey="Actual" stroke={isDark ? "#4ade80" : "#16a34a"} strokeWidth={2.5} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="Forecast" stroke={isDark ? "#60a5fa" : "#2563eb"} strokeWidth={2.5} strokeDasharray="6 4" dot={{ r: 3 }} />
                <Line type="monotone" dataKey="Tax Gap" stroke={isDark ? "#f87171" : "#dc2626"} strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </CollapsibleCard>

          <CollapsibleCard
            kind="table"
            title={`By Business Size — ${label}`}
            subtitle="Records, forecast, collections and tax gap for each business size"
          >
            <DataTable rows={bySize} rowKey="key" defaultSort={{ key: "gap", dir: "desc" }} columns={groupColumns("Size")} />
          </CollapsibleCard>

          <CollapsibleCard
            kind="table"
            title={`By Business Category — ${label}`}
            subtitle={`${byCategory.length} categories, largest tax gap first`}
          >
              <DataTable
                rows={byCategory}
                rowKey="key"
                defaultSort={{ key: "gap", dir: "desc" }}
                searchKeys={byCategory.length > 8 ? ["key"] : undefined}
                searchPlaceholder="Search category…"
                columns={groupColumns("Category")}
              />
          </CollapsibleCard>

          {!isViewer && (
            <CollapsibleCard
              kind="list"
              title={`Largest Tax Gaps — ${label}`}
              subtitle={`${topGaps.length} business record${topGaps.length === 1 ? "" : "s"} with the biggest shortfall, for follow-up (staff only)`}
            >
              <DataTable
                rows={topGaps}
                rowKey={(r) => `${r.business_id}-${r.year}-${r.quarter}`}
                searchKeys={["business_id", "business_category"]}
                searchPlaceholder="Search business ID or category…"
                defaultSort={{ key: "actual_tax_gap", dir: "desc" }}
                emptyText="No business in this barangay has a tax gap for this period."
                columns={[
                  {
                    key: "business_id",
                    label: "Business ID",
                    bold: true,
                    render: (r) =>
                      canAccessPage("lookup") ? (
                        <Link to={{ pathname: `/business/${encodeURIComponent(r.business_id)}`, search: location.search }}>{r.business_id}</Link>
                      ) : (
                        r.business_id
                      ),
                  },
                  { key: "business_category", label: "Category" },
                  { key: "business_size", label: "Size" },
                  { key: "period", label: "Period", sortValue: (r) => `${r.year}-${r.quarter}`, render: (r) => `${r.quarter} ${r.year}` },
                  { key: "forecasted_revenue", label: "Forecast", num: true, sortValue: (r) => num(r.forecasted_revenue), render: (r) => formatPeso(r.forecasted_revenue) },
                  { key: "actual_collected", label: "Collected", num: true, sortValue: (r) => num(r.actual_collected), render: (r) => formatPeso(r.actual_collected) },
                  { key: "actual_tax_gap", label: "Tax Gap", num: true, sortValue: (r) => num(r.actual_tax_gap), render: (r) => formatPeso(r.actual_tax_gap), style: () => ({ color: "var(--tp-danger-text)", fontWeight: 600 }) },
                ]}
              />
            </CollapsibleCard>
          )}
        </>
      )}
    </div>
  );
}
