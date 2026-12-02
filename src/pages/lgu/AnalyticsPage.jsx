import { useState, useEffect, useMemo } from "react";
import { useApp } from "../../context/AppContext";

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

const API_URL =
  import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV ? "http://localhost:5000" : "");

/* ==========================================================================
   COLORS

   Actual Revenue  = Green
   Forecast Revenue = Blue
   Tax Gap = Red
   Business Size / secondary = Light Orange
============================================================================ */

const COLORS = {
  actual: "#15803d",
  actualBorder: "#15803d",

  forecast: "#1d4ed8",
  forecastBorder: "#1d4ed8",

  // Tax Gap is RED
  taxGap: "#dc2626",
  taxGapBorder: "#dc2626",

  // Lighter orange for business-size visualization
  businessSize: "#f59e0b",
  businessSizeBorder: "#d97706",

  highRisk: "#b91c1c",
};

const PIE_COLORS = [
  "#ffd700", // Golden Yellow (slightly darker than pure yellow)
  "#8b5e3c", // Brown
  "#6d28d9", // Purple
  "#f97316", // Orange
];

const PIE_BORDER_COLORS = [
  "#b8860b", // Dark Goldenrod border
  "#5c4033", // Deep Brown border
  "#4c1d95", // Deep Violet border
  "#c2410c", // Burnt Orange border
];




/* ==========================================================================
   HELPERS
============================================================================ */

const toNumber = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

const formatMillion = (value) => {
  return `₱${toNumber(value).toFixed(1)}M`;
};

/* ==========================================================================
   COMPONENT
============================================================================ */

export default function AnalyticsPage() {
  const { getAuthHeaders } = useApp();
  /* ==========================================================================
     STATE
  ========================================================================== */

  const [predictions, setPredictions] = useState([]);
  const [years, setYears] = useState([]);
  const [year, setYear] = useState("");
  const [quarter, setQuarter] = useState("SUMMARY");

  const [loadingYears, setLoadingYears] = useState(true);
  const [loadingPredictions, setLoadingPredictions] =
    useState(true);

  const [error, setError] = useState(null);

  /* ==========================================================================
     FETCH YEARS + PREDICTIONS AT THE SAME TIME

     Previously:
       1. Fetch businesses
       2. Wait
       3. Fetch predictions

     Now:
       Fetch both simultaneously.

     This should reduce the initial loading time.
  ========================================================================== */

  useEffect(() => {
    const controller = new AbortController();

    const fetchAnalyticsData = async () => {
      setLoadingYears(true);
      setLoadingPredictions(true);
      setError(null);

      try {
        const [businessesResponse, predictionsResponse] =
          await Promise.all([
            fetch(`${API_URL}/api/businesses`, {
              signal: controller.signal,
              headers: getAuthHeaders(),
            }),

            fetch(
              `${API_URL}/api/predictions?page=1&limit=10000`,
              {
                signal: controller.signal,
                headers: getAuthHeaders(),
              }
            ),
          ]);

        /* ------------------------------------------------------------------
           BUSINESSES / YEARS
        ------------------------------------------------------------------ */

        if (!businessesResponse.ok) {
          throw new Error(
            `Years request failed: ${businessesResponse.status}`
          );
        }

        const businessesData =
          await businessesResponse.json();

        const uniqueYears = [
          ...new Set(
            (businessesData.rows || [])
              .map((row) => Number(row.year))
              .filter((value) => !Number.isNaN(value))
          ),
        ].sort((a, b) => b - a);

        setYears(uniqueYears);

        if (uniqueYears.length > 0) {
          setYear((currentYear) => {
            // Keep the currently selected year if it still exists.
            if (
              currentYear &&
              uniqueYears.includes(Number(currentYear))
            ) {
              return Number(currentYear);
            }

            return uniqueYears[0];
          });
        }

        /* ------------------------------------------------------------------
           PREDICTIONS
        ------------------------------------------------------------------ */

        if (!predictionsResponse.ok) {
          throw new Error(
            `Predictions request failed: ${predictionsResponse.status}`
          );
        }

        const predictionsData =
          await predictionsResponse.json();

        setPredictions(predictionsData.rows || []);
      } catch (err) {
        if (err.name !== "AbortError") {
          console.error(
            "Analytics fetch error:",
            err
          );

          setError(
            "Could not load analytics data."
          );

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

  /* ==========================================================================
     YEAR DATA
  ========================================================================== */

  const yearPredictions = useMemo(() => {
    return predictions.filter(
      (prediction) =>
        Number(prediction.year) === Number(year)
    );
  }, [predictions, year]);

  /* ==========================================================================
     ACTIVE DATA
  ========================================================================== */

  const activePredictions = useMemo(() => {
    if (quarter === "SUMMARY") {
      return yearPredictions;
    }

    return yearPredictions.filter(
      (prediction) =>
        prediction.quarter === quarter
    );
  }, [yearPredictions, quarter]);

  /* ==========================================================================
     ACTUAL REVENUE
  ========================================================================== */

  const actualRevenue = useMemo(() => {
    return activePredictions.reduce(
      (total, prediction) =>
        total +
        toNumber(
          prediction.actual_collected
        ),
      0
    );
  }, [activePredictions]);

  /* ==========================================================================
     FORECAST REVENUE
  ========================================================================== */

  const forecastRevenue = useMemo(() => {
    return activePredictions.reduce(
      (total, prediction) =>
        total +
        toNumber(
          prediction.forecasted_revenue
        ),
      0
    );
  }, [activePredictions]);

  /* ==========================================================================
     TOTAL TAX GAP
  ========================================================================== */

  const totalGap = useMemo(() => {
    return activePredictions.reduce(
      (total, prediction) =>
        total +
        toNumber(
          prediction.actual_tax_gap
        ),
      0
    );
  }, [activePredictions]);

  /* ==========================================================================
     BUSINESS SIZE BREAKDOWN
  ========================================================================== */

  const taxGapBySize = useMemo(() => {
    const result = {};

    activePredictions.forEach(
      (prediction) => {
        const size =
          prediction.business_size ||
          "Unknown";

        if (!result[size]) {
          result[size] = {
            size,
            gap: 0,
            collected: 0,
            forecast: 0,
          };
        }

        result[size].gap +=
          toNumber(
            prediction.actual_tax_gap
          ) / 1_000_000;

        result[size].collected +=
          toNumber(
            prediction.actual_collected
          ) / 1_000_000;

        result[size].forecast +=
          toNumber(
            prediction.forecasted_revenue
          ) / 1_000_000;
      }
    );

    return Object.values(result);
  }, [activePredictions]);

  /* ==========================================================================
     HIGH RISK
  ========================================================================== */

  const highRisk = taxGapBySize.filter(
    (item) => item.gap >= 2
  ).length;

  /* ==========================================================================
     YEARLY REVENUE
  ========================================================================== */

  const yearlyRevenue = useMemo(() => {
    return years
      .slice()
      .sort((a, b) => a - b)
      .map((selectedYear) => {
        const rows = predictions.filter(
          (prediction) =>
            Number(prediction.year) ===
            Number(selectedYear)
        );

        const actual = rows.reduce(
          (total, prediction) =>
            total +
            toNumber(
              prediction.actual_collected
            ),
          0
        );

        const forecast = rows.reduce(
          (total, prediction) =>
            total +
            toNumber(
              prediction.forecasted_revenue
            ),
          0
        );

        return {
          year: selectedYear,
          actual:
            actual / 1_000_000,
          forecast:
            forecast / 1_000_000,
        };
      });
  }, [years, predictions]);

  /* ==========================================================================
     REVENUE BY BUSINESS SIZE
  ========================================================================== */

  const revenueBySize = useMemo(() => {
    return taxGapBySize
      .filter(
        (item) => item.collected > 0
      )
      .map((item) => ({
        name: item.size,
        value: Number(
          item.collected.toFixed(2)
        ),
      }));
  }, [taxGapBySize]);

  /* ==========================================================================
     LOADING
  ========================================================================== */

  const loading =
    loadingYears ||
    loadingPredictions;

  /* ==========================================================================
     RENDER
  ========================================================================== */

  return (
    <div
      className="taxpredict-analytics"
      style={{
        position: "relative",
      }}
    >
      {/* ==================================================================
          HOVER COVER STYLES
      ================================================================== */}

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
            color: #ffffff;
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
            font-weight: 500;
            max-width: 310px;
          }
        `}
      </style>

      {/* ==================================================================
          FILTERS
      ================================================================== */}

      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "40px",
          marginBottom: 18,
          flexWrap: "wrap",
        }}
      >
        {/* YEAR SELECTOR */}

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
            }}
          >
            Year:
          </label>

          <select
            value={year}
            onChange={(event) => {
              setYear(
                Number(
                  event.target.value
                )
              );

              setQuarter("SUMMARY");
            }}
            disabled={
              loadingYears ||
              years.length === 0
            }
            style={{
              padding: "6px 10px",
              borderRadius: 6,
              border:
                "1px solid #cbd5e1",
              background: "#ffffff",
              cursor: "pointer",
            }}
          >
            {years.map(
              (selectedYear) => (
                <option
                  key={selectedYear}
                  value={selectedYear}
                >
                  {selectedYear}
                </option>
              )
            )}
          </select>
        </div>

        {/* SUMMARY / QUARTERS */}

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            flexWrap: "wrap",
          }}
        >
          {[
            "SUMMARY",
            ...QUARTERS,
          ].map(
            (buttonQuarter) => {
              const active =
                quarter ===
                buttonQuarter;

              return (
                <button
                  key={buttonQuarter}
                  onClick={() =>
                    setQuarter(
                      buttonQuarter
                    )
                  }
                  style={{
                    padding:
                      "6px 12px",
                    borderRadius: 6,
                    border:
                      "1px solid #cbd5e1",
                    background: active
                      ? "#1d4ed8"
                      : "#f8fafc",
                    color: active
                      ? "#ffffff"
                      : "#1e293b",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  {buttonQuarter ===
                  "SUMMARY"
                    ? "All"
                    : buttonQuarter}
                </button>
              );
            }
          )}
        </div>
      </div>

      {/* ==================================================================
          ERROR
      ================================================================== */}

      {error && (
        <div
          style={{
            marginBottom: 16,
            padding:
              "10px 14px",
            background: "#fef2f2",
            color: "#dc2626",
            borderRadius: 8,
            fontSize: 13,
          }}
        >
          {error}
        </div>
      )}

      {/* ==================================================================
          LOADING
      ================================================================== */}

      {loading ? (
        <div
          style={{
            padding: "30px 0",
            color: "#64748b",
            fontSize: 14,
          }}
        >
          Loading analytics...
        </div>
      ) : (
        <>
          {/* ================================================================
              METRIC CARDS
          ================================================================= */}

          <div
            className="grid-4"
            style={{
              marginBottom: 24,
            }}
          >
            {/* ============================================================
                ACTUAL REVENUE
            ============================================================= */}

            <div
              className="metric metric-hover-card"
              style={{
                position: "relative",
                overflow: "hidden",
                cursor: "help",
                minHeight: 140,
                border:
                  "1px solid #15803d",
              }}
            >
              <div className="lbl">
                Actual Revenue
              </div>

              <div
                className="val"
                style={{
                  color: "#15803d",
                }}
              >
                ₱
                {(
                  actualRevenue /
                  1_000_000
                ).toFixed(1)}
                M
              </div>

              <div className="sub">
                {quarter ===
                "SUMMARY"
                  ? `Annual actual — ${year}`
                  : `Actual collections — ${quarter} ${year}`}
              </div>

              {/* SOLID GREEN COVER */}

              <div
                className="metric-cover"
                style={{
                  background:
                    "#15803d",
                }}
              >
                <div className="metric-cover-title">
                  Actual Revenue
                </div>

                <div className="metric-cover-text">
                  Revenue recorded as
                  actually collected
                  for the selected
                  year or quarter.
                </div>
              </div>
            </div>

            {/* ============================================================
                FORECAST REVENUE
            ============================================================= */}

            <div
              className="metric metric-hover-card"
              style={{
                position: "relative",
                overflow: "hidden",
                cursor: "help",
                minHeight: 140,
                border:
                  "1px solid #1d4ed8",
              }}
            >
              <div className="lbl">
                Forecast Revenue
              </div>

              <div
                className="val"
                style={{
                  color: "#1d4ed8",
                }}
              >
                ₱
                {(
                  forecastRevenue /
                  1_000_000
                ).toFixed(1)}
                M
              </div>

              <div className="sub">
                {quarter ===
                "SUMMARY"
                  ? `Annual forecast — ${year}`
                  : `Forecast — ${quarter} ${year}`}
              </div>

              {/* SOLID BLUE COVER */}

              <div
                className="metric-cover"
                style={{
                  background:
                    "#1d4ed8",
                }}
              >
                <div className="metric-cover-title">
                  Forecast Revenue
                </div>

                <div className="metric-cover-text">
                  Estimated revenue
                  generated by the
                  system's predictive
                  model for the
                  selected period.
                </div>
              </div>
            </div>

            {/* ============================================================
                TAX GAP
            ============================================================= */}

            <div
              className="metric metric-hover-card"
              style={{
                position: "relative",
                overflow: "hidden",
                cursor: "help",
                minHeight: 140,
                border:
                  "1px solid #dc2626",
              }}
            >
              <div className="lbl">
                Total Business Tax Gap
              </div>

              <div
                className="val"
                style={{
                  color: "#dc2626",
                }}
              >
                ₱
                {(
                  totalGap /
                  1_000_000
                ).toFixed(1)}
                M
              </div>

              <div className="sub">
                {quarter ===
                "SUMMARY"
                  ? `Annual gap — ${year}`
                  : `${quarter} potential shortfall`}
              </div>

              {/* SOLID RED COVER */}

              <div
                className="metric-cover"
                style={{
                  background:
                    "#dc2626",
                }}
              >
                <div className="metric-cover-title">
                  Tax Gap
                </div>

                <div className="metric-cover-text">
                  The difference
                  identified by the
                  system between the
                  expected tax amount
                  and the amount
                  actually collected.
                </div>
              </div>
            </div>

            {/* ============================================================
                HIGH RISK
            ============================================================= */}

            <div
              className="metric metric-hover-card"
              style={{
                position: "relative",
                overflow: "hidden",
                cursor: "help",
                minHeight: 140,
                border:
                  "1px solid #b91c1c",
              }}
            >
              <div className="lbl">
                High-Risk Sizes
              </div>

              <div
                className="val"
                style={{
                  color: "#b91c1c",
                }}
              >
                {highRisk}
              </div>

              <div className="sub">
                Gap ≥ ₱2M
              </div>

              {/* SOLID DARK RED COVER */}

              <div
                className="metric-cover"
                style={{
                  background:
                    "#b91c1c",
                }}
              >
                <div className="metric-cover-title">
                  High-Risk Sizes
                </div>

                <div className="metric-cover-text">
                  Number of
                  business-size
                  categories where
                  the identified tax
                  gap reaches at least
                  ₱2M.
                </div>
              </div>
            </div>
          </div>

          {/* =================================================================
              YEARLY SUMMARY
          ================================================================= */}

          {quarter ===
            "SUMMARY" && (
            <>
              {/* ============================================================
                  YEARLY LINE GRAPH
              ============================================================= */}

              <div
                className="card"
                style={{
                  marginBottom: 20,
                }}
              >
                <div
                  style={{
                    marginBottom: 14,
                  }}
                >
                  <div
                    className="section-title"
                    style={{
                      marginBottom: 2,
                    }}
                  >
                    Business Tax Revenue —
                    Actual vs Forecast (₱M)
                  </div>

                  <div
                    style={{
                      fontSize: 12,
                      color: "#94a3b8",
                    }}
                  >
                    Yearly revenue
                    performance
                  </div>
                </div>

                <ResponsiveContainer
                  width="100%"
                  height={300}
                >
                  <LineChart
                    data={
                      yearlyRevenue
                    }
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="#e2e8f0"
                    />

                    <XAxis
                      dataKey="year"
                      tick={{
                        fontSize: 12,
                      }}
                      stroke="#cbd5e1"
                    />

                    <YAxis
                      tick={{
                        fontSize: 12,
                      }}
                      stroke="#cbd5e1"
                      label={{
                        value:
                          "₱ Million",
                        angle: -90,
                        position:
                          "insideLeft",
                        style: {
                          fontSize: 11,
                        },
                      }}
                    />

                    <Tooltip
                      formatter={(
                        value,
                        name
                      ) => [
                        `₱${toNumber(
                          value
                        ).toFixed(1)}M`,
                        name,
                      ]}
                    />

                    <Legend />

                    {/* ACTUAL */}

                    <Line
                      type="monotone"
                      dataKey="actual"
                      stroke={
                        COLORS.actual
                      }
                      strokeWidth={3}
                      dot={{
                        r: 5,
                        fill:
                          COLORS.actual,
                        stroke:
                          "#ffffff",
                        strokeWidth: 2,
                      }}
                      activeDot={{
                        r: 7,
                      }}
                      name="Actual Revenue"
                    />

                    {/* FORECAST */}

                    <Line
                      type="monotone"
                      dataKey="forecast"
                      stroke={
                        COLORS.forecast
                      }
                      strokeWidth={3}
                      dot={{
                        r: 5,
                        fill:
                          COLORS.forecast,
                        stroke:
                          "#ffffff",
                        strokeWidth: 2,
                      }}
                      activeDot={{
                        r: 7,
                      }}
                      name="Forecast Revenue"
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>

              {/* ============================================================
                  YEARLY BUSINESS SIZE BAR
              ============================================================= */}

              <div
                className="card"
                style={{
                  marginBottom: 20,
                }}
              >
                <div
                  style={{
                    marginBottom: 14,
                  }}
                >
                  <div
                    className="section-title"
                    style={{
                      marginBottom: 2,
                    }}
                  >
                    Tax Gap vs Actual
                    Collected by Business
                    Size (₱M)
                  </div>

                  <div
                    style={{
                      fontSize: 12,
                      color: "#94a3b8",
                    }}
                  >
                    Annual totals for{" "}
                    {year}
                  </div>
                </div>

                {taxGapBySize.length ===
                0 ? (
                  <div
                    style={{
                      fontSize: 13,
                      color: "#94a3b8",
                      padding:
                        "24px 0",
                      textAlign:
                        "center",
                    }}
                  >
                    No business-size
                    data available
                    for {year}.
                  </div>
                ) : (
                  <ResponsiveContainer
                    width="100%"
                    height={300}
                  >
                    <BarChart
                      data={
                        taxGapBySize
                      }
                      barCategoryGap="20%"
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="#e2e8f0"
                      />

                      <XAxis
                        dataKey="size"
                        tick={{
                          fontSize: 12,
                        }}
                        stroke="#cbd5e1"
                      />

                      <YAxis
                        tick={{
                          fontSize: 12,
                        }}
                        stroke="#cbd5e1"
                        label={{
                          value:
                            "₱ Million",
                          angle: -90,
                          position:
                            "insideLeft",
                          style: {
                            fontSize: 11,
                          },
                        }}
                      />

                      <Tooltip
                        formatter={(value) =>
                          formatMillion(
                            value
                          )
                        }
                      />

                      <Legend />

                      {/* ACTUAL COLLECTED = GREEN */}

                      <Bar
                        dataKey="collected"
                        fill={
                          COLORS.actual
                        }
                        stroke={
                          COLORS.actualBorder
                        }
                        strokeWidth={1}
                        name="Actual Collected"
                      />

                      {/* TAX GAP = RED */}

                      <Bar
                        dataKey="gap"
                        fill={
                          COLORS.taxGap
                        }
                        stroke={
                          COLORS.taxGapBorder
                        }
                        strokeWidth={1}
                        name="Tax Gap"
                      />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </>
          )}

          {/* =================================================================
              QUARTER VIEW
          ================================================================= */}

          {quarter !==
            "SUMMARY" && (
            <>
              {/* QUARTER HEADER */}

              <div
                style={{
                  marginBottom: 16,
                  fontSize: 14,
                  color: "#475569",
                  fontWeight: 600,
                }}
              >
                Revenue Analysis —{" "}
                {quarter} {year}
              </div>

              {/* ============================================================
                  QUARTER ACTUAL VS FORECAST
              ============================================================= */}

              <div
                className="card"
                style={{
                  marginBottom: 20,
                }}
              >
                <div
                  style={{
                    marginBottom: 14,
                  }}
                >
                  <div
                    className="section-title"
                    style={{
                      marginBottom: 2,
                    }}
                  >
                    {quarter} Revenue —
                    Actual vs Forecast (₱M)
                  </div>

                  <div
                    style={{
                      fontSize: 12,
                      color: "#94a3b8",
                    }}
                  >
                    Quarterly revenue
                    comparison for{" "}
                    {year}
                  </div>
                </div>

                <ResponsiveContainer
                  width="100%"
                  height={300}
                >
                  <BarChart
                    data={[
                      {
                        category:
                          quarter,
                        actual:
                          actualRevenue /
                          1_000_000,
                        forecast:
                          forecastRevenue /
                          1_000_000,
                      },
                    ]}
                    barCategoryGap="20%"
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="#e2e8f0"
                    />

                    <XAxis
                      dataKey="category"
                      tick={{
                        fontSize: 12,
                      }}
                      stroke="#cbd5e1"
                    />

                    <YAxis
                      tick={{
                        fontSize: 12,
                      }}
                      stroke="#cbd5e1"
                      label={{
                        value:
                          "₱ Million",
                        angle: -90,
                        position:
                          "insideLeft",
                        style: {
                          fontSize: 11,
                        },
                      }}
                    />

                    <Tooltip
                      formatter={(
                        value,
                        name
                      ) => [
                        `₱${toNumber(
                          value
                        ).toFixed(1)}M`,
                        name,
                      ]}
                    />

                    <Legend />

                    {/* ACTUAL */}

                    <Bar
                      dataKey="actual"
                      fill={
                        COLORS.actual
                      }
                      stroke={
                        COLORS.actualBorder
                      }
                      strokeWidth={1}
                      name="Actual Revenue"
                    />

                    {/* FORECAST */}

                    <Bar
                      dataKey="forecast"
                      fill={
                        COLORS.forecast
                      }
                      stroke={
                        COLORS.forecastBorder
                      }
                      strokeWidth={1}
                      name="Forecast Revenue"
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* ============================================================
                  QUARTER BUSINESS SIZE
              ============================================================= */}

              <div
                className="card"
                style={{
                  marginBottom: 20,
                }}
              >
                <div
                  style={{
                    marginBottom: 14,
                  }}
                >
                  <div
                    className="section-title"
                    style={{
                      marginBottom: 2,
                    }}
                  >
                    Tax Gap vs Actual
                    Collected by Business
                    Size (₱M)
                  </div>

                  <div
                    style={{
                      fontSize: 12,
                      color: "#94a3b8",
                    }}
                  >
                    {quarter} {year} —
                    business-size
                    breakdown
                  </div>
                </div>

                {taxGapBySize.length ===
                0 ? (
                  <div
                    style={{
                      fontSize: 13,
                      color: "#94a3b8",
                      padding:
                        "24px 0",
                      textAlign:
                        "center",
                    }}
                  >
                    No business-size
                    data available
                    for {quarter}{" "}
                    {year}.
                  </div>
                ) : (
                  <ResponsiveContainer
                    width="100%"
                    height={300}
                  >
                    <BarChart
                      data={
                        taxGapBySize
                      }
                      barCategoryGap="20%"
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="#e2e8f0"
                      />

                      <XAxis
                        dataKey="size"
                        tick={{
                          fontSize: 12,
                        }}
                        stroke="#cbd5e1"
                      />

                      <YAxis
                        tick={{
                          fontSize: 12,
                        }}
                        stroke="#cbd5e1"
                        label={{
                          value:
                            "₱ Million",
                          angle: -90,
                          position:
                            "insideLeft",
                          style: {
                            fontSize: 11,
                          },
                        }}
                      />

                      <Tooltip
                        formatter={(value) =>
                          formatMillion(
                            value
                          )
                        }
                      />

                      <Legend />

                      {/* ACTUAL = GREEN */}

                      <Bar
                        dataKey="collected"
                        fill={
                          COLORS.actual
                        }
                        stroke={
                          COLORS.actualBorder
                        }
                        strokeWidth={1}
                        name="Actual Collected"
                      />

                      {/* TAX GAP = RED */}

                      <Bar
                        dataKey="gap"
                        fill={
                          COLORS.taxGap
                        }
                        stroke={
                          COLORS.taxGapBorder
                        }
                        strokeWidth={1}
                        name="Tax Gap"
                      />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>

              {/* ============================================================
                  QUARTER PIE CHART
              ============================================================= */}

              <div
                className="card"
                style={{
                  marginBottom: 20,
                }}
              >
                <div
                  style={{
                    marginBottom: 14,
                  }}
                >
                  <div
                    className="section-title"
                    style={{
                      marginBottom: 2,
                    }}
                  >
                    {quarter} Actual Revenue by
                    Business Size
                  </div>

                  <div
                    style={{
                      fontSize: 12,
                      color: "#94a3b8",
                    }}
                  >
                    Share of actual
                    collected revenue
                    for {quarter}{" "}
                    {year}
                  </div>
                </div>

                {revenueBySize.length ===
                0 ? (
                  <div
                    style={{
                      fontSize: 13,
                      color: "#94a3b8",
                      padding:
                        "24px 0",
                      textAlign:
                        "center",
                    }}
                  >
                    No revenue data
                    available for{" "}
                    {quarter}{" "}
                    {year}.
                  </div>
                ) : (
                  <ResponsiveContainer
                    width="100%"
                    height={320}
                  >
                    <PieChart>
                      <Pie
                        data={
                          revenueBySize
                        }
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        outerRadius={110}
                        label={({
                          name,
                          percent,
                        }) =>
                          `${name} ${(
                            percent * 100
                          ).toFixed(1)}%`
                        }
                      >
                        {revenueBySize.map(
                          (
                            entry,
                            index
                          ) => (
                            <Cell
                              key={`cell-${index}`}
                              fill={
                                PIE_COLORS[
                                  index %
                                    PIE_COLORS.length
                                ]
                              }
                              stroke={
                                PIE_BORDER_COLORS[
                                  index %
                                    PIE_BORDER_COLORS.length
                                ]
                              }
                              strokeWidth={1}
                            />
                          )
                        )}
                      </Pie>

                      <Tooltip
                        formatter={(
                          value
                        ) =>
                          `₱${toNumber(
                            value
                          ).toFixed(1)}M`
                        }
                      />

                      <Legend />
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