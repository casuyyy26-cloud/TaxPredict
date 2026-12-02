import { useState, useEffect, useMemo } from "react";
import { useApp } from "../../context/AppContext";
import { useTheme, ThemeToggleButton } from "../../context/ThemeContext";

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

const PROD_API_URL = "https://tax-predict.vercel.app";
const API_URL =
  (typeof import.meta !== "undefined" && import.meta.env?.VITE_API_URL) ||
  process.env.REACT_APP_API_URL ||
  (typeof window !== "undefined" && window.location.hostname !== "localhost"
    ? ""
    : "http://localhost:5000");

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

const formatMillion = (value) => {
  return `₱${toNumber(value).toFixed(1)}M`;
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
        backgroundColor: isDark ? "#1e1f22" : "#ffffff",
        border: isDark ? "1px solid #3f4147" : "1px solid #cccccc",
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
        Actual Collected : {formatMillion(slice.collected)}
      </div>
      <div style={{ color: isDark ? "#60a5fa" : "#1d4ed8" }}>
        Forecast Revenue : {formatMillion(slice.forecast)}
      </div>
      <div style={{ color: isDark ? "#f87171" : "#dc2626" }}>
        Actual Tax Gap : {formatMillion(slice.gap)}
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
  const { getAuthHeaders } = useApp();
  const { isDark } = useTheme();

  const [predictions, setPredictions] = useState([]);
  const [years, setYears] = useState([]);
  const [year, setYear] = useState("");
  const [quarter, setQuarter] = useState("SUMMARY");

  const [loadingYears, setLoadingYears] = useState(true);
  const [loadingPredictions, setLoadingPredictions] = useState(true);
  const [error, setError] = useState(null);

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
    backgroundColor: isDark ? "#1e1f22" : "#ffffff",
    border: isDark ? "1px solid #3f4147" : "1px solid #cccccc",
    borderRadius: 0,
    boxShadow: "none",
    padding: "10px 12px",
    fontSize: 13,
  };
  const tooltipLabelStyle = {
    fontWeight: 800,
    color: isDark ? "#f2f3f5" : "#0f172a",
    marginBottom: 4,
  };
  const subtitleColor = isDark ? "#b5bac1" : "#64748b";

  useEffect(() => {
    const controller = new AbortController();

    const fetchJsonWithFallback = async (path) => {
      const headers = getAuthHeaders();
      try {
        const res = await fetch(`${API_URL}${path}`, {
          signal: controller.signal,
          headers,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return await res.json();
      } catch (err) {
        if (err.name === "AbortError") throw err;
        if (API_URL.includes("localhost")) {
          const fallbackRes = await fetch(`${PROD_API_URL}${path}`, {
            signal: controller.signal,
            headers,
          });
          if (!fallbackRes.ok) throw new Error(`HTTP ${fallbackRes.status}`);
          return await fallbackRes.json();
        }
        throw err;
      }
    };

    const fetchAnalyticsData = async () => {
      setLoadingYears(true);
      setLoadingPredictions(true);
      setError(null);

      try {
        const [businessesResult, predictionsResult] = await Promise.allSettled([
          fetchJsonWithFallback("/api/businesses"),
          fetchJsonWithFallback("/api/predictions?page=1&limit=10000"),
        ]);

        if (
          predictionsResult.status === "rejected" &&
          predictionsResult.reason?.name === "AbortError"
        ) {
          return;
        }

        const predictionRows =
          predictionsResult.status === "fulfilled"
            ? predictionsResult.value?.rows ||
              predictionsResult.value?.predictions ||
              []
            : [];

        const businessRows =
          businessesResult.status === "fulfilled"
            ? businessesResult.value?.rows || []
            : [];

        if (
          predictionsResult.status === "rejected" &&
          businessesResult.status === "rejected"
        ) {
          throw predictionsResult.reason;
        }

        setPredictions(predictionRows);

        const combinedYearSource =
          businessRows.length > 0 ? businessRows : predictionRows;

        const uniqueYears = [
          ...new Set(
            combinedYearSource
              .map((row) => Number(row.year))
              .filter((value) => !Number.isNaN(value) && value > 0)
          ),
        ].sort((a, b) => b - a);

        setYears(uniqueYears);

        if (uniqueYears.length > 0) {
          setYear((currentYear) => {
            if (currentYear && uniqueYears.includes(Number(currentYear))) {
              return Number(currentYear);
            }
            return uniqueYears[0];
          });
        }
      } catch (err) {
        if (err.name !== "AbortError") {
          console.error("Analytics fetch error:", err);
          setError("Could not load analytics data.");
          setPredictions([]);
        }
      } finally {
        setLoadingYears(false);
        setLoadingPredictions(false);
      }
    };

    fetchAnalyticsData();

    return () => controller.abort();
  }, []);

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
          count: 0,
        };
      }

      result[size].gap += toNumber(prediction.actual_tax_gap) / 1_000_000;
      result[size].collected +=
        toNumber(prediction.actual_collected) / 1_000_000;
      result[size].forecast +=
        toNumber(prediction.forecasted_revenue) / 1_000_000;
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

      return {
        period: q,
        actual: actual / 1_000_000,
        forecast: forecast / 1_000_000,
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
        item.forecast > 0
          ? Math.round((item.collected / item.forecast) * 100)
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
      {/* HOVER COVER STYLES */}
      <style>
        {`
          .taxpredict-analytics
          .metric-hover-card
          .metric-cover {
            position: absolute;
            inset: 0;
            display: flex;
            flex-direction: column;
            justify-content: center;
            padding: 22px;
            opacity: 0;
            transform: translateY(8px);
            transition:
              opacity 0.18s ease,
              transform 0.18s ease;
            pointer-events: none;
            z-index: 5;
            border-radius: inherit;
          }

          .taxpredict-analytics
          .metric-hover-card:hover
          .metric-cover {
            opacity: 1;
            transform: translateY(0);
          }

          .taxpredict-analytics
          .metric-cover-title {
            font-size: 18px;
            font-weight: 800;
            line-height: 1.2;
            margin-bottom: 9px;
          }

          .taxpredict-analytics
          .metric-cover-text {
            font-size: 13px;
            line-height: 1.55;
            font-weight: 600;
            max-width: 310px;
          }
        `}
      </style>

      {/* FILTERS + THEME TOGGLE */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "24px",
          marginBottom: 18,
          flexWrap: "wrap",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
          }}
        >
          <label
            style={{
              fontWeight: 600,
              color: isDark ? "#dbdee1" : "#0f172a",
            }}
          >
            Year:
          </label>

          <select
            value={year}
            onChange={(event) => {
              setYear(Number(event.target.value));
              setQuarter("SUMMARY");
            }}
            disabled={loadingYears || years.length === 0}
            style={{
              padding: "6px 10px",
              borderRadius: 6,
              border: isDark ? "1px solid #3f4147" : "1px solid #cbd5e1",
              background: isDark ? "#1e1f22" : "#ffffff",
              color: isDark ? "#f2f3f5" : "#0f172a",
              cursor: "pointer",
            }}
          >
            {years.map((selectedYear) => (
              <option key={selectedYear} value={selectedYear}>
                {selectedYear}
              </option>
            ))}
          </select>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            flexWrap: "wrap",
          }}
        >
          {["SUMMARY", ...QUARTERS].map((buttonQuarter) => {
            const active = quarter === buttonQuarter;

            return (
              <button
                key={buttonQuarter}
                onClick={() => setQuarter(buttonQuarter)}
                style={{
                  padding: "6px 12px",
                  borderRadius: 6,
                  border: isDark ? "1px solid #3f4147" : "1px solid #cbd5e1",
                  background: active
                    ? isDark
                      ? "#5865f2"
                      : "#2563eb"
                    : isDark
                    ? "#383a40"
                    : "#f8fafc",
                  color: active
                    ? "#ffffff"
                    : isDark
                    ? "#dbdee1"
                    : "#1e293b",
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {buttonQuarter === "SUMMARY" ? "All" : buttonQuarter}
              </button>
            );
          })}
        </div>

        <ThemeToggleButton style={{ marginLeft: "auto" }} />
      </div>

      {/* ERROR */}
      {error && (
        <div
          style={{
            marginBottom: 16,
            padding: "10px 14px",
            background: isDark ? "#3e292d" : "#fef2f2",
            color: isDark ? "#fca5a5" : "#dc2626",
            borderRadius: 8,
            fontSize: 13,
          }}
        >
          {error}
        </div>
      )}

      {/* LOADING */}
      {loading ? (
        <div
          style={{
            padding: "30px 0",
            color: subtitleColor,
            fontSize: 14,
          }}
        >
          Loading analytics...
        </div>
      ) : (
        <>
          {/* METRIC CARDS (DISCORD CHARCOAL-TINTED PASTEL PALETTE) */}
          <div className="grid-4" style={{ marginBottom: 24 }}>
            {/* ACTUAL REVENUE — PASTEL MINT GREEN */}
            <div
              className="metric metric-hover-card"
              style={{
                position: "relative",
                overflow: "hidden",
                cursor: "help",
                minHeight: 140,
                background: isDark ? "#273832" : "#f0fdf4",
                border: "1.5px solid #4ade80",
              }}
            >
              <div className="lbl">Actual Revenue</div>
              <div
                className="val"
                style={{ color: isDark ? "#86efac" : "#15803d" }}
              >
                ₱{(actualRevenue / 1_000_000).toFixed(1)}M
              </div>
              <div className="sub">
                {quarter === "SUMMARY"
                  ? `Annual actual — ${year}`
                  : `Actual collections — ${quarter} ${year}`}
              </div>

              <div
                className="metric-cover"
                style={{ background: "#86efac", color: "#1e1f22" }}
              >
                <div
                  className="metric-cover-title"
                  style={{ color: "#1e1f22" }}
                >
                  Actual Revenue
                </div>
                <div
                  className="metric-cover-text"
                  style={{ color: "#2b2d31" }}
                >
                  Revenue recorded as actually collected for the selected year
                  or quarter.
                </div>
              </div>
            </div>

            {/* FORECAST REVENUE — PASTEL SKY BLUE */}
            <div
              className="metric metric-hover-card"
              style={{
                position: "relative",
                overflow: "hidden",
                cursor: "help",
                minHeight: 140,
                background: isDark ? "#283347" : "#eff6ff",
                border: "1.5px solid #60a5fa",
              }}
            >
              <div className="lbl">Forecast Revenue</div>
              <div
                className="val"
                style={{ color: isDark ? "#93c5fd" : "#1d4ed8" }}
              >
                ₱{(forecastRevenue / 1_000_000).toFixed(1)}M
              </div>
              <div className="sub">
                {quarter === "SUMMARY"
                  ? `Annual forecast — ${year}`
                  : `Forecast — ${quarter} ${year}`}
              </div>

              <div
                className="metric-cover"
                style={{ background: "#93c5fd", color: "#1e1f22" }}
              >
                <div
                  className="metric-cover-title"
                  style={{ color: "#1e1f22" }}
                >
                  Forecast Revenue
                </div>
                <div
                  className="metric-cover-text"
                  style={{ color: "#2b2d31" }}
                >
                  Estimated revenue generated by the system's predictive model
                  for the selected period.
                </div>
              </div>
            </div>

            {/* TOTAL BUSINESS TAX GAP — PASTEL CORAL RED */}
            <div
              className="metric metric-hover-card"
              style={{
                position: "relative",
                overflow: "hidden",
                cursor: "help",
                minHeight: 140,
                background: isDark ? "#3e292d" : "#fef2f2",
                border: "1.5px solid #f87171",
              }}
            >
              <div className="lbl">Total Business Tax Gap</div>
              <div
                className="val"
                style={{ color: isDark ? "#fca5a5" : "#dc2626" }}
              >
                ₱{(totalGap / 1_000_000).toFixed(1)}M
              </div>
              <div className="sub">
                {quarter === "SUMMARY"
                  ? `Annual gap — ${year}`
                  : `${quarter} potential shortfall`}
              </div>

              <div
                className="metric-cover"
                style={{ background: "#fca5a5", color: "#1e1f22" }}
              >
                <div
                  className="metric-cover-title"
                  style={{ color: "#1e1f22" }}
                >
                  Tax Gap
                </div>
                <div
                  className="metric-cover-text"
                  style={{ color: "#2b2d31" }}
                >
                  The difference identified by the system between the expected
                  tax amount and the amount actually collected.
                </div>
              </div>
            </div>

            {/* HIGH-RISK SIZES — PASTEL PEACH ORANGE */}
            <div
              className="metric metric-hover-card"
              style={{
                position: "relative",
                overflow: "hidden",
                cursor: "help",
                minHeight: 140,
                background: isDark ? "#3e3127" : "#fff7ed",
                border: "1.5px solid #fb923c",
              }}
            >
              <div className="lbl">High-Risk Sizes</div>
              <div
                className="val"
                style={{ color: isDark ? "#fdba74" : "#ea580c" }}
              >
                {highRisk}
              </div>
              <div className="sub">Gap ≥ ₱2M</div>

              <div
                className="metric-cover"
                style={{ background: "#fdba74", color: "#1e1f22" }}
              >
                <div
                  className="metric-cover-title"
                  style={{ color: "#1e1f22" }}
                >
                  High-Risk Sizes
                </div>
                <div
                  className="metric-cover-text"
                  style={{ color: "#2b2d31" }}
                >
                  Number of business-size categories where the identified tax
                  gap reaches at least ₱2M.
                </div>
              </div>
            </div>
          </div>

          {/* =================================================================
              YEARLY SUMMARY VIEW ("All") — ALL 4 CHARTS
          ================================================================= */}
          {quarter === "SUMMARY" && (
            <>
              {/* CHART 1: QUARTERLY LINE GRAPH FOR SELECTED YEAR */}
              <div className="card" style={{ marginBottom: 20 }}>
                <div style={{ marginBottom: 14 }}>
                  <div className="section-title" style={{ marginBottom: 2 }}>
                    Business Tax Revenue — Actual vs Forecast (₱M) — {year}
                  </div>
                  <div
                    style={{
                      fontSize: 12.5,
                      color: subtitleColor,
                      fontWeight: 500,
                    }}
                  >
                    Quarterly revenue performance for {year}
                  </div>
                </div>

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
                        `₱${toNumber(value).toFixed(1)}M`,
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
              </div>

              {/* CHART 2: TAX GAP VS ACTUAL COLLECTED BY BUSINESS SIZE */}
              <div className="card" style={{ marginBottom: 20 }}>
                <div style={{ marginBottom: 14 }}>
                  <div className="section-title" style={{ marginBottom: 2 }}>
                    Tax Gap vs Actual Collected by Business Size (₱M) — {year}
                  </div>
                  <div
                    style={{
                      fontSize: 12.5,
                      color: subtitleColor,
                      fontWeight: 500,
                    }}
                  >
                    Annual totals for {year}
                  </div>
                </div>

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
                          formatMillion(value),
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
              </div>

              {/* CHART 3: FORECAST VS ACTUAL REVENUE BY BUSINESS SIZE */}
              <div className="card" style={{ marginBottom: 20 }}>
                <div style={{ marginBottom: 14 }}>
                  <div className="section-title" style={{ marginBottom: 2 }}>
                    Forecast vs Actual Revenue by Business Size (₱M) — {year}
                  </div>
                  <div
                    style={{
                      fontSize: 12.5,
                      color: subtitleColor,
                      fontWeight: 500,
                    }}
                  >
                    Projected vs collected revenue per business tier for {year}
                  </div>
                </div>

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
                          formatMillion(value),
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
              </div>

              {/* CHART 4: ANNUAL ACTUAL REVENUE SHARE BY BUSINESS SIZE (PIE) */}
              <div className="card" style={{ marginBottom: 20 }}>
                <div style={{ marginBottom: 14 }}>
                  <div className="section-title" style={{ marginBottom: 2 }}>
                    Actual Revenue by Business Size — {year}
                  </div>
                  <div
                    style={{
                      fontSize: 12.5,
                      color: subtitleColor,
                      fontWeight: 500,
                    }}
                  >
                    Share of annual collected revenue for {year}
                  </div>
                </div>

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
              </div>
            </>
          )}

          {/* =================================================================
              QUARTER VIEW (Q1 - Q4)
          ================================================================= */}
          {quarter !== "SUMMARY" && (
            <>
              <div
                style={{
                  marginBottom: 16,
                  fontSize: 14,
                  color: isDark ? "#dbdee1" : "#334155",
                  fontWeight: 700,
                }}
              >
                Revenue Analysis — {quarter} {year}
              </div>

              <div className="card" style={{ marginBottom: 20 }}>
                <div style={{ marginBottom: 14 }}>
                  <div className="section-title" style={{ marginBottom: 2 }}>
                    {quarter} Revenue — Actual vs Forecast (₱M) — {year}
                  </div>
                  <div
                    style={{
                      fontSize: 12.5,
                      color: subtitleColor,
                      fontWeight: 500,
                    }}
                  >
                    Quarterly revenue comparison for {quarter} {year}
                  </div>
                </div>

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
                        `₱${toNumber(value).toFixed(1)}M`,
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
              </div>

              <div className="card" style={{ marginBottom: 20 }}>
                <div style={{ marginBottom: 14 }}>
                  <div className="section-title" style={{ marginBottom: 2 }}>
                    Tax Gap vs Actual Collected by Business Size (₱M) — {quarter}{" "}
                    {year}
                  </div>
                  <div
                    style={{
                      fontSize: 12.5,
                      color: subtitleColor,
                      fontWeight: 500,
                    }}
                  >
                    Business-size breakdown for {quarter} {year}
                  </div>
                </div>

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
                          formatMillion(value),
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
              </div>

              <div className="card" style={{ marginBottom: 20 }}>
                <div style={{ marginBottom: 14 }}>
                  <div className="section-title" style={{ marginBottom: 2 }}>
                    {quarter} Actual Revenue by Business Size — {year}
                  </div>
                  <div
                    style={{
                      fontSize: 12.5,
                      color: subtitleColor,
                      fontWeight: 500,
                    }}
                  >
                    Share of actual collected revenue for {quarter} {year}
                  </div>
                </div>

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
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}