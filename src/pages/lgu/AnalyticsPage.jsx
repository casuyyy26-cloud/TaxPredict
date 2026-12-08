import { useState, useMemo } from "react";
import { usePredictions, useBusinesses, useApiData, yearsOf } from "../../data/api";
import { useApp } from "../../context/AppContext";
import TargetProgress, { CITY_SCOPE, targetScope, findTarget } from "../../components/ui/TargetProgress";
import NeedsAttention from "./NeedsAttention";
import TargetEditorModal from "./TargetEditorModal";
import { usePeriod } from "../../hooks/usePeriod";
import PeriodFilter from "../../components/ui/PeriodFilter";
import DataTable from "../../components/ui/DataTable";
import ChartDropdownCard from "../../components/ui/CollapsibleCard";
import { useOpenBarangay } from "../../hooks/useOpenBarangay";
import { displayBarangay } from "../../utils/barangay";
import { useTheme } from "../../context/ThemeContext";
import StatCard from "../../components/ui/StatCard";
import { SkeletonPage } from "../../components/ui/Skeleton";
import { InlineAlert } from "../../components/ui/Feedback";
import { formatPeso, formatPesoCompact, formatPercent, formatCount, formatPesoFromMillions } from "../../utils/format";

import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
} from "recharts";

const QUARTERS = ["Q1", "Q2", "Q3", "Q4"];

const COLORS = {
  actual: "#4ade80",
  actualBorder: "#16a34a",

  forecast: "#60a5fa",
  forecastBorder: "#2563eb",

  taxGap: "#f87171",
  taxGapBorder: "#dc2626",

  businessSize: "#fbbf24",
  businessSizeBorder: "#d97706",

  highRisk: "#ef4444",
};

const PIE_COLORS = [
  "#fde047", // Pastel Yellow (MICRO)
  "#5eead4", // Pastel Blue-Green (SMALL)
  "#60a5fa", // Pastel Sky Blue (MEDIUM)
  "#fdba74", // Pastel Peach Orange (LARGE)
];

const PIE_BORDER_COLORS = [
  "#ca8a04",
  "#0d9488",
  "#2563eb",
  "#ea580c",
];

const PIE_TEXT_LIGHT = [
  "#a16207",
  "#0f766e",
  "#1d4ed8",
  "#c2410c",
];

const PIE_TEXT_DARK = [
  "#fde047",
  "#5eead4",
  "#93c5fd",
  "#fdba74",
];

const toNumber = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

function CustomPieTooltip({ active, payload, year, quarter, isDark }) {
  if (!active || !payload || payload.length === 0) return null;

  const slice = payload[0]?.payload;
  if (!slice) return null;

  const periodLabel = quarter === "SUMMARY" ? `${year}` : `${quarter} ${year}`;
  const headerColor = isDark ? "#f2f3f5" : "#0f172a";
  const mutedTextColor = isDark ? "#dbdee1" : "#334155";

  return (
    <div
      style={{
        backgroundColor: "var(--tp-input)",
        border: "1px solid var(--tp-border-input)",
        padding: "10px 12px",
        fontFamily: "Inter, Arial, sans-serif",
        fontSize: 13,
        lineHeight: 1.65,
      }}
    >
      <div
        style={{
          fontWeight: 800,
          color: headerColor,
          marginBottom: 4,
        }}
      >
        {slice.name} — {periodLabel}
      </div>

      <div style={{ color: isDark ? "#4ade80" : "#15803d" }}>
        Actual Collected : {formatPesoFromMillions(slice.collected)}
      </div>
      <div style={{ color: isDark ? "#60a5fa" : "#1d4ed8" }}>
        Forecast Revenue : {formatPesoFromMillions(slice.forecast)}
      </div>
      <div style={{ color: "var(--tp-danger)" }}>
        Actual Tax Gap : {formatPesoFromMillions(slice.gap)}
      </div>
      <div style={{ color: isDark ? "#2dd4bf" : "#0d9488" }}>
        Revenue Share : {slice.share}%
      </div>
      <div style={{ color: mutedTextColor }}>
        Collection Rate : {slice.collectionRate}%
      </div>
      <div style={{ color: mutedTextColor }}>
        Records Evaluated : {slice.count.toLocaleString("en-PH")}
      </div>
    </div>
  );
}


export default function AnalyticsPage() {
  const { isDark } = useTheme();
  const { isHeadOfOffice } = useApp();
  const targetsRes = useApiData("/api/targets");
  const [editingTargets, setEditingTargets] = useState(false);

  // Shared with the other pages: downloaded once, filters kept in the address.
  const predictionsRes = usePredictions();
  const businessesRes = useBusinesses();
  const predictions = predictionsRes.rows;
  const period = usePeriod();
  const openBarangay = useOpenBarangay();

  const years = useMemo(() => {
    const source = businessesRes.rows.length > 0 ? businessesRes.rows : predictions;
    return yearsOf(source);
  }, [businessesRes.rows, predictions]);

  // This page always shows one year: the chosen one, or the latest.
  const year = years.includes(Number(period.year)) ? Number(period.year) : years[0] || "";
  const quarter = period.quarter === "ALL" ? "SUMMARY" : period.quarter;
  const loadingYears = businessesRes.loading;
  const loadingPredictions = predictionsRes.loading;
  const error = predictionsRes.error;

  /* Discord Charcoal Grid, Axis & Tooltip Styles */
  const gridStroke = isDark ? "#3f4147" : "#cbd5e1";
  const axisStroke = isDark ? "#949ba4" : "#64748b";
  const axisTickStyle = {
    fill: isDark ? "#dbdee1" : "#334155",
    fontSize: 12,
    fontWeight: 600,
  };
  const yAxisLabel = {
    value: "₱ Million",
    angle: -90,
    position: "insideLeft",
    fill: isDark ? "#dbdee1" : "#334155",
    style: {
      fontSize: 12,
      fontWeight: 600,
    },
  };
  const legendStyle = {
    paddingTop: 8,
    fontSize: 13,
    fontWeight: 600,
    color: isDark ? "#f2f3f5" : "#1e293b",
  };
  const tooltipContentStyle = {
    backgroundColor: "var(--tp-input)",
    border: "1px solid var(--tp-border-input)",
    borderRadius: 0,
    boxShadow: "none",
    padding: "10px 12px",
    fontSize: 13,
  };
  const tooltipLabelStyle = {
    fontWeight: 800,
    color: "var(--tp-text)",
    marginBottom: 4,
  };
  const subtitleColor = isDark ? "#b5bac1" : "#64748b";


  const yearPredictions = useMemo(() => {
    return predictions.filter(
      (prediction) => Number(prediction.year) === Number(year)
    );
  }, [predictions, year]);

  const activePredictions = useMemo(() => {
    if (quarter === "SUMMARY") {
      return yearPredictions;
    }

    return yearPredictions.filter(
      (prediction) => prediction.quarter === quarter
    );
  }, [yearPredictions, quarter]);

  const actualRevenue = useMemo(() => {
    return activePredictions.reduce(
      (total, prediction) => total + toNumber(prediction.actual_collected),
      0
    );
  }, [activePredictions]);

  const forecastRevenue = useMemo(() => {
    return activePredictions.reduce(
      (total, prediction) => total + toNumber(prediction.forecasted_revenue),
      0
    );
  }, [activePredictions]);

  const totalGap = useMemo(() => {
    return activePredictions.reduce(
      (total, prediction) => total + toNumber(prediction.actual_tax_gap),
      0
    );
  }, [activePredictions]);

  const taxGapBySize = useMemo(() => {
    const sizeOrder = ["MICRO", "SMALL", "MEDIUM", "LARGE"];
    const result = {};

    activePredictions.forEach((prediction) => {
      const size = (prediction.business_size || "Unknown").toUpperCase();

      if (!result[size]) {
        result[size] = {
          size,
          gap: 0,
          collected: 0,
          forecast: 0,
          due: 0,
          count: 0,
        };
      }

      result[size].gap += toNumber(prediction.actual_tax_gap) / 1_000_000;
      result[size].collected +=
        toNumber(prediction.actual_collected) / 1_000_000;
      result[size].forecast +=
        toNumber(prediction.forecasted_revenue) / 1_000_000;
      result[size].due += toNumber(prediction.tax_due) / 1_000_000;
      result[size].count += 1;
    });

    return Object.values(result).sort((a, b) => {
      const idxA = sizeOrder.indexOf(a.size);
      const idxB = sizeOrder.indexOf(b.size);
      if (idxA === -1 && idxB === -1) return a.size.localeCompare(b.size);
      if (idxA === -1) return 1;
      if (idxB === -1) return -1;
      return idxA - idxB;
    });
  }, [activePredictions]);

  const highRisk = taxGapBySize.filter((item) => item.gap >= 2).length;

  // Per-barangay totals (in pesos) for the card detail popups.
  const byBarangay = useMemo(() => {
    const groups = {};
    activePredictions.forEach((p) => {
      const name = p.barangay || "Unknown";
      if (!groups[name]) groups[name] = { barangay: name, collected: 0, forecast: 0, due: 0, gap: 0, count: 0 };
      groups[name].collected += toNumber(p.actual_collected);
      groups[name].forecast += toNumber(p.forecasted_revenue);
      groups[name].due += toNumber(p.tax_due);
      groups[name].gap += toNumber(p.actual_tax_gap);
      groups[name].count += 1;
    });
    return Object.values(groups);
  }, [activePredictions]);

  const periodText = quarter === "SUMMARY" ? `${year}` : `${quarter} ${year}`;

  // Same period one year earlier, for the "vs last year" change on the cards.
  const previous = useMemo(() => {
    const prevYear = Number(year) - 1;
    const rows = predictions.filter(
      (p) => Number(p.year) === prevYear && (quarter === "SUMMARY" || p.quarter === quarter)
    );
    const sum = (field) => rows.reduce((t, p) => t + toNumber(p[field]), 0);
    return {
      label: `vs ${quarter === "SUMMARY" ? prevYear : `${quarter} ${prevYear}`}`,
      hasData: rows.length > 0,
      actual: sum("actual_collected"),
      forecast: sum("forecasted_revenue"),
      gap: sum("actual_tax_gap"),
    };
  }, [predictions, year, quarter]);

  // Yearly collection target: progress uses the whole year, whatever quarter is shown.
  const yearCollected = useMemo(
    () => yearPredictions.reduce((t, p) => t + toNumber(p.actual_collected), 0),
    [yearPredictions]
  );
  const quartersOnRecord = useMemo(
    () => new Set(yearPredictions.map((p) => String(p.quarter).toUpperCase())).size,
    [yearPredictions]
  );
  const targets = targetsRes.data?.targets;
  const cityTarget = findTarget(targets, year, CITY_SCOPE);
  const targetBarangays = useMemo(
    () => [...new Set(predictions.map((p) => p.barangay).filter(Boolean))],
    [predictions]
  );
  const lastYearCollected = useMemo(() => {
    const out = { [CITY_SCOPE]: 0 };
    predictions.forEach((p) => {
      if (Number(p.year) !== Number(year) - 1) return;
      const k = targetScope(p.barangay);
      out[k] = (out[k] || 0) + toNumber(p.actual_collected);
      out[CITY_SCOPE] += toNumber(p.actual_collected);
    });
    return out;
  }, [predictions, year]);

  const changeFrom = (now, before) =>
    previous.hasData && before > 0 ? ((now - before) / before) * 100 : null;

  // Forecast vs. actual for every period on record, oldest first.
  const accuracyByPeriod = useMemo(() => {
    const groups = {};
    predictions.forEach((p) => {
      const key = `${p.year}-${String(p.quarter).toUpperCase()}`;
      if (!groups[key]) groups[key] = { key, year: Number(p.year), quarter: String(p.quarter).toUpperCase(), forecast: 0, actual: 0 };
      groups[key].forecast += toNumber(p.forecasted_revenue);
      groups[key].actual += toNumber(p.actual_collected);
    });
    return Object.values(groups)
      .filter((g) => g.forecast > 0)
      .map((g) => ({
        ...g,
        period: `${g.quarter} ${g.year}`,
        accuracy: Math.max(0, 100 - (Math.abs(g.forecast - g.actual) / g.forecast) * 100),
        difference: g.actual - g.forecast,
      }))
      .sort((a, b) => a.year - b.year || a.quarter.localeCompare(b.quarter));
  }, [predictions]);

  const averageAccuracy =
    accuracyByPeriod.length > 0
      ? accuracyByPeriod.reduce((t, g) => t + g.accuracy, 0) / accuracyByPeriod.length
      : null;

  const barangayColumns = (extra) => [
    { key: "barangay", label: "Barangay", bold: true, render: (r) => displayBarangay(r.barangay) },
    ...extra,
  ];

  const selectedYearRevenueTrend = useMemo(() => {
    const quarterSeries = QUARTERS.map((q) => {
      const rows = yearPredictions.filter(
        (prediction) => String(prediction.quarter).toUpperCase() === q
      );

      const actual = rows.reduce(
        (total, prediction) => total + toNumber(prediction.actual_collected),
        0
      );

      const forecast = rows.reduce(
        (total, prediction) => total + toNumber(prediction.forecasted_revenue),
        0
      );
      const due = rows.reduce((total, prediction) => total + toNumber(prediction.tax_due), 0);

      return {
        period: q,
        actual: actual / 1_000_000,
        forecast: forecast / 1_000_000,
        due: due / 1_000_000,
        hasRows: rows.length > 0,
      };
    }).filter((item) => item.hasRows);

    if (quarterSeries.length > 0) {
      return quarterSeries;
    }

    const actual = yearPredictions.reduce(
      (total, prediction) => total + toNumber(prediction.actual_collected),
      0
    );
    const forecast = yearPredictions.reduce(
      (total, prediction) => total + toNumber(prediction.forecasted_revenue),
      0
    );

    return year
      ? [
          {
            period: String(year),
            actual: actual / 1_000_000,
            forecast: forecast / 1_000_000,
          },
        ]
      : [];
  }, [yearPredictions, year]);

  const revenueBySize = useMemo(() => {
    const valid = taxGapBySize.filter((item) => item.collected > 0);
    const totalCollectedM = valid.reduce((sum, item) => sum + item.collected, 0);

    return valid.map((item, idx) => ({
      name: item.size,
      value: Number(item.collected.toFixed(2)),
      collected: item.collected,
      forecast: item.forecast,
      gap: item.gap,
      count: item.count,
      share:
        totalCollectedM > 0
          ? ((item.collected / totalCollectedM) * 100).toFixed(1)
          : "0.0",
      collectionRate:
        item.due > 0
          ? Math.round((item.collected / item.due) * 100)
          : 0,
      fill: PIE_COLORS[idx % PIE_COLORS.length],
      borderColor: PIE_BORDER_COLORS[idx % PIE_BORDER_COLORS.length],
      lightText: PIE_TEXT_LIGHT[idx % PIE_TEXT_LIGHT.length],
      darkText: PIE_TEXT_DARK[idx % PIE_TEXT_DARK.length],
    }));
  }, [taxGapBySize]);

  const renderColoredPieLabel = ({
    cx,
    cy,
    midAngle,
    outerRadius,
    name,
    percent,
    index,
  }) => {
    const RADIAN = Math.PI / 180;
    const radius = outerRadius + 24;
    const x = cx + radius * Math.cos(-midAngle * RADIAN);
    const y = cy + radius * Math.sin(-midAngle * RADIAN);
    const labelColor = isDark
      ? PIE_TEXT_DARK[index % PIE_TEXT_DARK.length]
      : PIE_TEXT_LIGHT[index % PIE_TEXT_LIGHT.length];

    return (
      <text
        x={x}
        y={y}
        fill={labelColor}
        textAnchor={x > cx ? "start" : "end"}
        dominantBaseline="central"
        style={{ fontSize: 13, fontWeight: 700 }}
      >
        {`${name} ${(percent * 100).toFixed(1)}%`}
      </text>
    );
  };

  const loading = loadingYears || loadingPredictions;

  return (
    <div
      className="taxpredict-analytics"
      style={{
        position: "relative",
      }}
    >
      {/* FILTERS (shared with the other pages) */}
      <PeriodFilter
        years={years}
        year={String(year)}
        quarter={period.quarter}
        allowAllYears={false}
        onYear={(y) => period.setPeriod({ year: y, quarter: "ALL" })}
        onQuarter={period.setQuarter}
        disabled={loadingYears && years.length === 0}
      />

      {/* ERROR */}
      {error && <InlineAlert type="error" style={{ marginBottom: 16 }}>{error}</InlineAlert>}

      {/* LOADING */}
      {loading ? (
        <SkeletonPage cards={4} rows={6} />
      ) : (
        <>
          {year && (
            <TargetProgress
              year={year}
              target={cityTarget}
              collected={yearCollected}
              quarters={quartersOnRecord}
              title="City Collection Target"
              onEdit={isHeadOfOffice ? () => setEditingTargets(true) : undefined}
              editLabel={cityTarget ? "Edit targets" : "Set target"}
            />
          )}

          {/* METRIC CARDS: click any card for a breakdown */}
          <div className="grid-4" style={{ marginBottom: 24 }}>
            <StatCard
              tone="green"
              label="Actual Revenue"
              description="Revenue recorded as actually collected for the selected year or quarter."
              value={formatPesoCompact(actualRevenue)}
              valueTitle={formatPeso(actualRevenue)}
              hint={quarter === "SUMMARY" ? `Annual actual — ${year}` : `Actual collections — ${quarter} ${year}`}
              trend={{ change: changeFrom(actualRevenue, previous.actual), goodWhenUp: true, label: previous.label }}
              detailsTitle="Actual Revenue Breakdown"
              detailsSubtitle={`Collections by quarter and barangay · ${periodText}`}
              details={() => (
                <>
                  {quarter === "SUMMARY" && selectedYearRevenueTrend.length > 0 && (
                    <>
                      <div className="section-title" style={{ fontSize: 13 }}>By Quarter</div>
                      <table style={{ marginBottom: 18 }}>
                        <thead>
                          <tr>
                            <th>Quarter</th>
                            <th className="tp-num">Actual</th>
                            <th className="tp-num">Forecast</th>
                            <th className="tp-num">Tax Due</th>
                            <th className="tp-num">Collection Rate</th>
                          </tr>
                        </thead>
                        <tbody>
                          {selectedYearRevenueTrend.map((r) => (
                            <tr key={r.period}>
                              <td style={{ fontWeight: 600 }}>{r.period}</td>
                              <td className="tp-num">{formatPeso(r.actual * 1e6)}</td>
                              <td className="tp-num">{formatPeso(r.forecast * 1e6)}</td>
                              <td className="tp-num">{formatPeso(r.due * 1e6)}</td>
                              <td className="tp-num">
                                {r.due > 0 ? formatPercent((r.actual / r.due) * 100) : "—"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </>
                  )}
                  <div className="section-title" style={{ fontSize: 13 }}>By Barangay</div>
                  <DataTable
                    rows={byBarangay}
                    rowKey="barangay"
                    searchKeys={["barangay"]}
                    searchPlaceholder="Search barangay…"
                    defaultSort={{ key: "collected", dir: "desc" }}
                    onRowClick={(r) => openBarangay(r.barangay)}
                    rowTitle={(r) => `Open ${r.barangay} profile`}
                    columns={barangayColumns([
                      { key: "collected", label: "Actual Collected", num: true, render: (r) => formatPeso(r.collected) },
                      {
                        key: "share",
                        label: "Share",
                        num: true,
                        sortValue: (r) => r.collected,
                        render: (r) => (actualRevenue > 0 ? formatPercent((r.collected / actualRevenue) * 100) : "0.0%"),
                      },
                      { key: "count", label: "Records", num: true, render: (r) => formatCount(r.count) },
                    ])}
                  />
                </>
              )}
            />

            <StatCard
              tone="blue"
              label="Forecast Revenue"
              description="Estimated revenue generated by the system's predictive model for the selected period."
              value={formatPesoCompact(forecastRevenue)}
              valueTitle={formatPeso(forecastRevenue)}
              hint={quarter === "SUMMARY" ? `Annual forecast — ${year}` : `Forecast — ${quarter} ${year}`}
              trend={{ change: changeFrom(forecastRevenue, previous.forecast), goodWhenUp: true, label: previous.label }}
              detailsTitle="Forecast vs. Actual by Barangay"
              detailsSubtitle={`ML forecast compared with actual collections · ${periodText}`}
              details={() => (
                <DataTable
                  rows={byBarangay}
                  rowKey="barangay"
                  searchKeys={["barangay"]}
                  searchPlaceholder="Search barangay…"
                  defaultSort={{ key: "forecast", dir: "desc" }}
                  onRowClick={(r) => openBarangay(r.barangay)}
                  rowTitle={(r) => `Open ${r.barangay} profile`}
                  columns={barangayColumns([
                    { key: "forecast", label: "Forecast", num: true, render: (r) => formatPeso(r.forecast) },
                    { key: "due", label: "Tax Due", num: true, render: (r) => formatPeso(r.due) },
                    { key: "collected", label: "Actual", num: true, render: (r) => formatPeso(r.collected) },
                    {
                      key: "difference",
                      label: "Difference",
                      num: true,
                      sortValue: (r) => r.collected - r.forecast,
                      style: (r) => ({
                        color: r.collected - r.forecast < 0 ? "var(--tp-danger-text)" : "var(--tp-success-text)",
                        fontWeight: 600,
                      }),
                      render: (r) => {
                        const diff = r.collected - r.forecast;
                        return `${diff < 0 ? "−" : "+"}${formatPeso(Math.abs(diff))}`;
                      },
                    },
                    {
                      key: "rate",
                      label: "Collection Rate",
                      num: true,
                      sortValue: (r) => (r.due > 0 ? r.collected / r.due : null),
                      render: (r) => (r.due > 0 ? formatPercent((r.collected / r.due) * 100) : "—"),
                    },
                  ])}
                />
              )}
            />

            <StatCard
              tone="red"
              label="Total Business Tax Gap"
              description="The difference identified by the system between the expected tax amount and the amount actually collected."
              value={formatPesoCompact(totalGap)}
              valueTitle={formatPeso(totalGap)}
              hint={quarter === "SUMMARY" ? `Annual gap — ${year}` : `${quarter} potential shortfall`}
              trend={{ change: changeFrom(totalGap, previous.gap), goodWhenUp: false, label: previous.label }}
              detailsTitle="Where the Tax Gap Is"
              detailsSubtitle={`Expected tax minus actual collections · ${periodText}`}
              details={() => (
                <>
                  <div className="section-title" style={{ fontSize: 13 }}>By Business Size</div>
                  <table style={{ marginBottom: 18 }}>
                    <thead>
                      <tr>
                        <th>Size</th>
                        <th className="tp-num">Tax Gap</th>
                        <th className="tp-num">Share of Gap</th>
                        <th className="tp-num">Records</th>
                      </tr>
                    </thead>
                    <tbody>
                      {taxGapBySize.map((r) => (
                        <tr key={r.size}>
                          <td style={{ fontWeight: 600 }}>{r.size}</td>
                          <td className="tp-num">{formatPeso(r.gap * 1e6)}</td>
                          <td className="tp-num">
                            {totalGap > 0 ? formatPercent(((r.gap * 1e6) / totalGap) * 100) : "0.0%"}
                          </td>
                          <td className="tp-num">{formatCount(r.count)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="section-title" style={{ fontSize: 13 }}>By Barangay</div>
                  <DataTable
                    rows={byBarangay}
                    rowKey="barangay"
                    searchKeys={["barangay"]}
                    searchPlaceholder="Search barangay…"
                    defaultSort={{ key: "gap", dir: "desc" }}
                    onRowClick={(r) => openBarangay(r.barangay)}
                    rowTitle={(r) => `Open ${r.barangay} profile`}
                    columns={barangayColumns([
                      {
                        key: "gap",
                        label: "Tax Gap",
                        num: true,
                        style: () => ({ color: "var(--tp-danger-text)", fontWeight: 600 }),
                        render: (r) => formatPeso(r.gap),
                      },
                      {
                        key: "gapShare",
                        label: "Share of Gap",
                        num: true,
                        sortValue: (r) => r.gap,
                        render: (r) => (totalGap > 0 ? formatPercent((r.gap / totalGap) * 100) : "0.0%"),
                      },
                    ])}
                  />
                </>
              )}
            />

            <StatCard
              tone="amber"
              label="High-Risk Sizes"
              description="Number of business-size categories where the identified tax gap reaches at least ₱2M."
              value={highRisk}
              hint={`Business-size categories with a tax gap of ₱2M or more`}
              detailsTitle="Business Sizes by Risk"
              detailsSubtitle={`A size is high-risk when its tax gap reaches ₱2M · ${periodText}`}
              modalSize="md"
              details={() => (
                <table>
                  <thead>
                    <tr>
                      <th>Size</th>
                      <th className="tp-num">Tax Gap</th>
                      <th className="tp-num">Collected</th>
                      <th className="tp-num">Collection Rate</th>
                      <th style={{ textAlign: "center" }}>Risk</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...taxGapBySize]
                      .sort((a, b) => b.gap - a.gap)
                      .map((r) => (
                        <tr key={r.size}>
                          <td style={{ fontWeight: 600 }}>{r.size}</td>
                          <td className="tp-num">{formatPeso(r.gap * 1e6)}</td>
                          <td className="tp-num">{formatPeso(r.collected * 1e6)}</td>
                          <td className="tp-num">
                            {r.due > 0 ? formatPercent((r.collected / r.due) * 100) : "—"}
                          </td>
                          <td style={{ textAlign: "center" }}>
                            <span className={`badge ${r.gap >= 2 ? "badge-red" : "badge-green"}`}>
                              {r.gap >= 2 ? "HIGH RISK" : "OK"}
                            </span>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              )}
            />
          </div>

          {year && <NeedsAttention predictions={predictions} year={year} quarter={quarter} />}

          {/* =================================================================
              YEARLY SUMMARY VIEW ("All") — COLLAPSIBLE DROPDOWN CHARTS
          ================================================================= */}
          {quarter === "SUMMARY" && (
            <>
              {/* CHART 1: QUARTERLY LINE GRAPH FOR SELECTED YEAR */}
              <ChartDropdownCard
                title={`Business Tax Revenue — Actual vs Forecast (₱M) — ${year}`}
                subtitle={`Quarterly revenue performance for ${year}`}
              >
                <ResponsiveContainer width="100%" height={300}>
                  <LineChart data={selectedYearRevenueTrend}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                    <XAxis
                      dataKey="period"
                      tick={axisTickStyle}
                      stroke={axisStroke}
                    />
                    <YAxis
                      tick={axisTickStyle}
                      stroke={axisStroke}
                      label={yAxisLabel}
                    />
                    <Tooltip
                      contentStyle={tooltipContentStyle}
                      labelStyle={tooltipLabelStyle}
                      labelFormatter={(label) =>
                        label === String(year) ? `${year}` : `${label} — ${year}`
                      }
                      formatter={(value, name) => [
                        formatPesoFromMillions(value),
                        name,
                      ]}
                    />
                    <Legend wrapperStyle={legendStyle} />
                    <Line
                      type="monotone"
                      dataKey="actual"
                      stroke={COLORS.actual}
                      strokeWidth={3.5}
                      dot={{
                        r: 5.5,
                        fill: COLORS.actual,
                        stroke: COLORS.actualBorder,
                        strokeWidth: 2,
                      }}
                      activeDot={{ r: 7 }}
                      name="Actual Revenue"
                    />
                    <Line
                      type="monotone"
                      dataKey="forecast"
                      stroke={COLORS.forecast}
                      strokeWidth={3.5}
                      dot={{
                        r: 5.5,
                        fill: COLORS.forecast,
                        stroke: COLORS.forecastBorder,
                        strokeWidth: 2,
                      }}
                      activeDot={{ r: 7 }}
                      name="Forecast Revenue"
                    />
                  </LineChart>
                </ResponsiveContainer>
              </ChartDropdownCard>

              {/* CHART 2: TAX GAP VS ACTUAL COLLECTED BY BUSINESS SIZE */}
              <ChartDropdownCard
                title={`Tax Gap vs Actual Collected by Business Size (₱M) — ${year}`}
                subtitle={`Annual totals for ${year}`}
              >
                {taxGapBySize.length === 0 ? (
                  <div
                    style={{
                      fontSize: 13,
                      color: subtitleColor,
                      padding: "24px 0",
                      textAlign: "center",
                    }}
                  >
                    No business-size data available for {year}.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height={300}>
                    <BarChart data={taxGapBySize} barCategoryGap="20%">
                      <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                      <XAxis
                        dataKey="size"
                        tick={axisTickStyle}
                        stroke={axisStroke}
                      />
                      <YAxis
                        tick={axisTickStyle}
                        stroke={axisStroke}
                        label={yAxisLabel}
                      />
                      <Tooltip
                        contentStyle={tooltipContentStyle}
                        labelStyle={tooltipLabelStyle}
                        labelFormatter={(label) => `${label} — ${year}`}
                        formatter={(value, name) => [
                          formatPesoFromMillions(value),
                          name,
                        ]}
                      />
                      <Legend wrapperStyle={legendStyle} />
                      <Bar
                        dataKey="collected"
                        fill={COLORS.actual}
                        stroke={COLORS.actualBorder}
                        strokeWidth={1.5}
                        radius={[4, 4, 0, 0]}
                        name="Actual Collected"
                      />
                      <Bar
                        dataKey="gap"
                        fill={COLORS.taxGap}
                        stroke={COLORS.taxGapBorder}
                        strokeWidth={1.5}
                        radius={[4, 4, 0, 0]}
                        name="Tax Gap"
                      />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </ChartDropdownCard>

              {/* CHART 3: FORECAST VS ACTUAL REVENUE BY BUSINESS SIZE */}
              <ChartDropdownCard
                title={`Forecast vs Actual Revenue by Business Size (₱M) — ${year}`}
                subtitle={`Projected vs collected revenue per business tier for ${year}`}
              >
                {taxGapBySize.length === 0 ? (
                  <div
                    style={{
                      fontSize: 13,
                      color: subtitleColor,
                      padding: "24px 0",
                      textAlign: "center",
                    }}
                  >
                    No business-size revenue data available for {year}.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height={300}>
                    <BarChart data={taxGapBySize} barCategoryGap="20%">
                      <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                      <XAxis
                        dataKey="size"
                        tick={axisTickStyle}
                        stroke={axisStroke}
                      />
                      <YAxis
                        tick={axisTickStyle}
                        stroke={axisStroke}
                        label={yAxisLabel}
                      />
                      <Tooltip
                        contentStyle={tooltipContentStyle}
                        labelStyle={tooltipLabelStyle}
                        labelFormatter={(label) => `${label} — ${year}`}
                        formatter={(value, name) => [
                          formatPesoFromMillions(value),
                          name,
                        ]}
                      />
                      <Legend wrapperStyle={legendStyle} />
                      <Bar
                        dataKey="forecast"
                        fill={COLORS.businessSize}
                        stroke={COLORS.businessSizeBorder}
                        strokeWidth={1.5}
                        radius={[4, 4, 0, 0]}
                        name="Forecast Revenue"
                      />
                      <Bar
                        dataKey="collected"
                        fill={COLORS.actual}
                        stroke={COLORS.actualBorder}
                        strokeWidth={1.5}
                        radius={[4, 4, 0, 0]}
                        name="Actual Collected"
                      />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </ChartDropdownCard>

              {/* CHART 4: ANNUAL ACTUAL REVENUE SHARE BY BUSINESS SIZE (PIE) */}
              <ChartDropdownCard
                title={`Actual Revenue by Business Size — ${year}`}
                subtitle={`Share of annual collected revenue for ${year}`}
              >
                {revenueBySize.length === 0 ? (
                  <div
                    style={{
                      fontSize: 13,
                      color: subtitleColor,
                      padding: "24px 0",
                      textAlign: "center",
                    }}
                  >
                    No revenue data available for {year}.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height={330}>
                    <PieChart>
                      <Pie
                        data={revenueBySize}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        outerRadius={112}
                        label={renderColoredPieLabel}
                        labelLine={{ stroke: axisStroke, strokeWidth: 1.2 }}
                      >
                        {revenueBySize.map((entry, index) => (
                          <Cell
                            key={`summary-cell-${index}`}
                            fill={entry.fill}
                            stroke={entry.borderColor}
                            strokeWidth={1.5}
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        content={
                          <CustomPieTooltip
                            year={year}
                            quarter={quarter}
                            isDark={isDark}
                          />
                        }
                      />
                      <Legend
                        wrapperStyle={legendStyle}
                        formatter={(value, entry) => {
                          const labelColor = isDark
                            ? entry?.payload?.darkText || "#f2f3f5"
                            : entry?.payload?.lightText || "#1e293b";
                          return (
                            <span style={{ color: labelColor, fontWeight: 700 }}>
                              {value}
                            </span>
                          );
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </ChartDropdownCard>
            </>
          )}

          {/* =================================================================
              QUARTER VIEW (Q1 - Q4) — COLLAPSIBLE DROPDOWN CHARTS
          ================================================================= */}
          {quarter !== "SUMMARY" && (
            <>
              <div
                style={{
                  marginBottom: 16,
                  fontSize: 14,
                  color: "var(--tp-text-2)",
                  fontWeight: 700,
                }}
              >
                Revenue Analysis — {quarter} {year}
              </div>

              <ChartDropdownCard
                title={`${quarter} Revenue — Actual vs Forecast (₱M) — ${year}`}
                subtitle={`Quarterly revenue comparison for ${quarter} ${year}`}
              >
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart
                    data={[
                      {
                        category: `${quarter} ${year}`,
                        actual: actualRevenue / 1_000_000,
                        forecast: forecastRevenue / 1_000_000,
                      },
                    ]}
                    barCategoryGap="20%"
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                    <XAxis
                      dataKey="category"
                      tick={axisTickStyle}
                      stroke={axisStroke}
                    />
                    <YAxis
                      tick={axisTickStyle}
                      stroke={axisStroke}
                      label={yAxisLabel}
                    />
                    <Tooltip
                      contentStyle={tooltipContentStyle}
                      labelStyle={tooltipLabelStyle}
                      labelFormatter={(label) => `${label}`}
                      formatter={(value, name) => [
                        formatPesoFromMillions(value),
                        name,
                      ]}
                    />
                    <Legend wrapperStyle={legendStyle} />
                    <Bar
                      dataKey="actual"
                      fill={COLORS.actual}
                      stroke={COLORS.actualBorder}
                      strokeWidth={1.5}
                      radius={[4, 4, 0, 0]}
                      name="Actual Revenue"
                    />
                    <Bar
                      dataKey="forecast"
                      fill={COLORS.forecast}
                      stroke={COLORS.forecastBorder}
                      strokeWidth={1.5}
                      radius={[4, 4, 0, 0]}
                      name="Forecast Revenue"
                    />
                  </BarChart>
                </ResponsiveContainer>
              </ChartDropdownCard>

              <ChartDropdownCard
                title={`Tax Gap vs Actual Collected by Business Size (₱M) — ${quarter} ${year}`}
                subtitle={`Business-size breakdown for ${quarter} ${year}`}
              >
                {taxGapBySize.length === 0 ? (
                  <div
                    style={{
                      fontSize: 13,
                      color: subtitleColor,
                      padding: "24px 0",
                      textAlign: "center",
                    }}
                  >
                    No business-size data available for {quarter} {year}.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height={300}>
                    <BarChart data={taxGapBySize} barCategoryGap="20%">
                      <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                      <XAxis
                        dataKey="size"
                        tick={axisTickStyle}
                        stroke={axisStroke}
                      />
                      <YAxis
                        tick={axisTickStyle}
                        stroke={axisStroke}
                        label={yAxisLabel}
                      />
                      <Tooltip
                        contentStyle={tooltipContentStyle}
                        labelStyle={tooltipLabelStyle}
                        labelFormatter={(label) =>
                          `${label} — ${quarter} ${year}`
                        }
                        formatter={(value, name) => [
                          formatPesoFromMillions(value),
                          name,
                        ]}
                      />
                      <Legend wrapperStyle={legendStyle} />
                      <Bar
                        dataKey="collected"
                        fill={COLORS.actual}
                        stroke={COLORS.actualBorder}
                        strokeWidth={1.5}
                        radius={[4, 4, 0, 0]}
                        name="Actual Collected"
                      />
                      <Bar
                        dataKey="gap"
                        fill={COLORS.taxGap}
                        stroke={COLORS.taxGapBorder}
                        strokeWidth={1.5}
                        radius={[4, 4, 0, 0]}
                        name="Tax Gap"
                      />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </ChartDropdownCard>

              <ChartDropdownCard
                title={`${quarter} Actual Revenue by Business Size — ${year}`}
                subtitle={`Share of actual collected revenue for ${quarter} ${year}`}
              >
                {revenueBySize.length === 0 ? (
                  <div
                    style={{
                      fontSize: 13,
                      color: subtitleColor,
                      padding: "24px 0",
                      textAlign: "center",
                    }}
                  >
                    No revenue data available for {quarter} {year}.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height={330}>
                    <PieChart>
                      <Pie
                        data={revenueBySize}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        outerRadius={112}
                        label={renderColoredPieLabel}
                        labelLine={{ stroke: axisStroke, strokeWidth: 1.2 }}
                      >
                        {revenueBySize.map((entry, index) => (
                          <Cell
                            key={`cell-${index}`}
                            fill={entry.fill}
                            stroke={entry.borderColor}
                            strokeWidth={1.5}
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        content={
                          <CustomPieTooltip
                            year={year}
                            quarter={quarter}
                            isDark={isDark}
                          />
                        }
                      />
                      <Legend
                        wrapperStyle={legendStyle}
                        formatter={(value, entry) => {
                          const labelColor = isDark
                            ? entry?.payload?.darkText || "#f2f3f5"
                            : entry?.payload?.lightText || "#1e293b";
                          return (
                            <span style={{ color: labelColor, fontWeight: 700 }}>
                              {value}
                            </span>
                          );
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </ChartDropdownCard>
            </>
          )}

          {/* FORECAST ACCURACY: how close forecasts came to actual collections */}
          {accuracyByPeriod.length > 0 && (
            <ChartDropdownCard
              title={`Forecast Accuracy — ${averageAccuracy !== null ? formatPercent(averageAccuracy) : "—"} average`}
              subtitle="How close each period's forecast came to what was actually collected (100% = exact)"
            >
              <ResponsiveContainer width="100%" height={260}>
                <LineChart data={accuracyByPeriod}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                  <XAxis dataKey="period" tick={axisTickStyle} stroke={axisStroke} />
                  <YAxis domain={[0, 100]} tick={axisTickStyle} stroke={axisStroke} unit="%" />
                  <Tooltip
                    contentStyle={tooltipContentStyle}
                    labelStyle={tooltipLabelStyle}
                    formatter={(value) => [formatPercent(value), "Accuracy"]}
                  />
                  <Line
                    type="monotone"
                    dataKey="accuracy"
                    name="Accuracy"
                    stroke={isDark ? "#a5b4fc" : "#4f46e5"}
                    strokeWidth={3}
                    dot={{ r: 4 }}
                  />
                </LineChart>
              </ResponsiveContainer>
              <div style={{ marginTop: 16 }}>
                <DataTable
                  rows={accuracyByPeriod}
                  rowKey="key"
                  defaultSort={{ key: "key", dir: "desc" }}
                  columns={[
                    { key: "key", label: "Period", bold: true, render: (r) => r.period },
                    { key: "forecast", label: "Forecast", num: true, render: (r) => formatPeso(r.forecast) },
                    { key: "actual", label: "Actual", num: true, render: (r) => formatPeso(r.actual) },
                    {
                      key: "difference",
                      label: "Difference",
                      num: true,
                      style: (r) => ({
                        color: r.difference < 0 ? "var(--tp-danger-text)" : "var(--tp-success-text)",
                        fontWeight: 600,
                      }),
                      render: (r) => `${r.difference < 0 ? "−" : "+"}${formatPeso(Math.abs(r.difference))}`,
                    },
                    { key: "accuracy", label: "Accuracy", num: true, render: (r) => formatPercent(r.accuracy) },
                  ]}
                />
              </div>
            </ChartDropdownCard>
          )}
        </>
      )}
      {isHeadOfOffice && year && (
        <TargetEditorModal
          open={editingTargets}
          onClose={() => setEditingTargets(false)}
          year={year}
          targets={targets}
          barangays={targetBarangays}
          lastYear={lastYearCollected}
          onSaved={targetsRes.reload}
        />
      )}
    </div>
  );
}
