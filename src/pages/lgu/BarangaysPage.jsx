import { useState, useEffect, useMemo } from "react";
import { ChevronDown } from "lucide-react";
import { useApp } from "../../context/AppContext";
import { useTheme } from "../../context/ThemeContext";

export default function DistrictsPage() {
  const { getAuthHeaders } = useApp();
  const { isDark } = useTheme();
  const [districts, setDistricts] = useState([]);
  const [years, setYears] = useState([]);
  const [year, setYear] = useState("ALL");
  const [quarter, setQuarter] = useState("ALL");
  const [selectedBarangay, setSelectedBarangay] = useState("ALL");
  const [tableOpen, setTableOpen] = useState(false);
  const [tableHovered, setTableHovered] = useState(false);
  const [loading, setLoading] = useState(true);

  const API_URL =
    import.meta.env.VITE_API_URL ||
    (import.meta.env.DEV ? "http://localhost:5000" : "");

  // ============================================================
  // FETCH AVAILABLE YEARS
  // ============================================================
  const fetchYears = async () => {
    try {
      const res = await fetch(`${API_URL}/api/businesses`, {
        headers: getAuthHeaders(),
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      const data = await res.json();

      const uniqueYears = [
        ...new Set(
          (data.rows || [])
            .map((r) => Number(r.year))
            .filter((y) => Number.isFinite(y))
        ),
      ].sort((a, b) => b - a);

      setYears(uniqueYears);
    } catch (err) {
      console.error("Year fetch error:", err);
      setYears([]);
    }
  };

  // ============================================================
  // FETCH DISTRICTS
  // ============================================================
  const fetchDistricts = async () => {
    setLoading(true);

    try {
      const params = new URLSearchParams();

      params.set("page", "1");
      params.set("limit", "1000");

      if (year !== "ALL") {
        params.set("year", year);
      }

      if (quarter !== "ALL") {
        params.set("quarter", quarter);
      }

      const url = `${API_URL}/api/districts?${params.toString()}`;

      const res = await fetch(url, {
        headers: getAuthHeaders(),
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      const data = await res.json();

      setDistricts(data.rows || []);
      setSelectedBarangay("ALL");
    } catch (err) {
      console.error("District fetch error:", err);
      setDistricts([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchYears();
  }, []);

  useEffect(() => {
    fetchDistricts();
  }, [year, quarter]);

  // ============================================================
  // FILTERED DISTRICTS FOR DROPDOWN TABLE
  // ============================================================
  const visibleDistricts = useMemo(() => {
    if (selectedBarangay === "ALL") return districts;
    return districts.filter((d) => d.barangay === selectedBarangay);
  }, [districts, selectedBarangay]);

  // ============================================================
  // SUMMARY METRICS
  // ============================================================
  const total = districts.reduce(
    (sum, d) => sum + Number(d.actual_collected || 0),
    0
  );

  const totalBiz = districts.reduce(
    (sum, d) => sum + Number(d.businesses || 0),
    0
  );

  const avgComp = districts.length
    ? (
        districts.reduce(
          (sum, d) => sum + Number(d.performance_score || 0),
          0
        ) / districts.length
      ).toFixed(1)
    : "0.0";

  // ============================================================
  // CURRENT PERIOD LABEL
  // ============================================================
  let periodLabel = "Overall";

  if (year !== "ALL" && quarter !== "ALL") {
    periodLabel = `${year} ${quarter}`;
  } else if (year !== "ALL" && quarter === "ALL") {
    periodLabel = `${year} — All Quarters`;
  } else if (year === "ALL" && quarter !== "ALL") {
    periodLabel = `${quarter} — All Years`;
  }

  const headingColor = isDark ? "#f2f3f5" : "#0f172a";
  const mutedColor = isDark ? "#b5bac1" : "#64748b";

  if (loading) {
    return (
      <div
        style={{
          padding: "30px",
          color: mutedColor,
        }}
      >
        Loading district analytics…
      </div>
    );
  }

  return (
    <div className="taxpredict-districts">
      {/* HOVER COVER STYLES FOR SUMMARY METRIC CARDS */}
      <style>
        {`
          .taxpredict-districts
          .metric-hover-card
          .metric-cover {
            position: absolute;
            inset: 0;
            display: flex;
            flex-direction: column;
            justify-content: center;
            padding: 20px;
            opacity: 0;
            transform: translateY(8px);
            transition:
              opacity 0.18s ease,
              transform 0.18s ease;
            pointer-events: none;
            z-index: 5;
            border-radius: inherit;
          }

          .taxpredict-districts
          .metric-hover-card:hover
          .metric-cover {
            opacity: 1;
            transform: translateY(0);
          }

          .taxpredict-districts
          .metric-cover-title {
            font-size: 16.5px;
            font-weight: 800;
            line-height: 1.2;
            margin-bottom: 7px;
          }

          .taxpredict-districts
          .metric-cover-text {
            font-size: 12.5px;
            line-height: 1.5;
            font-weight: 600;
          }
        `}
      </style>

      {/* ========================================================
          FILTERS
      ========================================================= */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "32px",
          marginBottom: 18,
          flexWrap: "wrap",
        }}
      >
        {/* YEAR */}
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
            onChange={(e) => setYear(e.target.value)}
            style={{
              padding: "8px 12px",
              minWidth: "130px",
              borderRadius: 6,
              border: isDark ? "1px solid #3f4147" : "1px solid #cbd5e1",
              background: isDark ? "#1e1f22" : "#ffffff",
              color: isDark ? "#f2f3f5" : "#0f172a",
              fontWeight: 500,
              cursor: "pointer",
              outline: "none",
            }}
          >
            <option value="ALL">Overall</option>

            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>

        {/* QUARTER */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            flexWrap: "wrap",
          }}
        >
          <label
            style={{
              fontWeight: 600,
              color: isDark ? "#dbdee1" : "#0f172a",
            }}
          >
            Quarter:
          </label>

          {["ALL", "Q1", "Q2", "Q3", "Q4"].map((q) => {
            const label = q === "ALL" ? "All" : q;
            const active = quarter === q;

            return (
              <button
                key={q}
                onClick={() => setQuarter(q)}
                style={{
                  padding: "8px 14px",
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
                  transition: "all 0.15s ease",
                }}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* ========================================================
          CURRENT SELECTION
      ========================================================= */}
      <div
        style={{
          marginBottom: 20,
          color: mutedColor,
          fontSize: 14,
        }}
      >
        Showing district analytics for{" "}
        <strong style={{ color: headingColor }}>
          {periodLabel}
        </strong>
      </div>

      {/* ========================================================
          HOVERABLE SUMMARY METRIC CARDS
      ========================================================= */}
      <div
        className="grid-3"
        style={{
          marginBottom: 20,
        }}
      >
        {/* TOTAL BUSINESS TAX */}
        <div
          className="metric metric-hover-card"
          style={{
            position: "relative",
            overflow: "hidden",
            cursor: "help",
            minHeight: 120,
            background: isDark ? "#283347" : "#eff6ff",
            border: "1.5px solid #60a5fa",
          }}
        >
          <div className="lbl">Total Business Tax</div>

          <div
            className="val"
            style={{
              color: isDark ? "#93c5fd" : "#1d4ed8",
            }}
          >
            ₱{total.toFixed(1)}M
          </div>

          <div
            className="metric-cover"
            style={{ background: "#93c5fd", color: "#1e1f22" }}
          >
            <div className="metric-cover-title" style={{ color: "#1e1f22" }}>
              Total Business Tax
            </div>
            <div className="metric-cover-text" style={{ color: "#2b2d31" }}>
              Combined actual business tax collected across all evaluated Cabuyao
              barangays for {periodLabel}.
            </div>
          </div>
        </div>

        {/* REGISTERED BUSINESSES */}
        <div
          className="metric metric-hover-card"
          style={{
            position: "relative",
            overflow: "hidden",
            cursor: "help",
            minHeight: 120,
            background: isDark ? "#2f3147" : "#eef2ff",
            border: "1.5px solid #818cf8",
          }}
        >
          <div className="lbl">Total Registered Businesses</div>

          <div
            className="val"
            style={{
              color: isDark ? "#c7d2fe" : "#3730a3",
            }}
          >
            {totalBiz.toLocaleString()}
          </div>

          <div
            className="metric-cover"
            style={{ background: "#c7d2fe", color: "#1e1f22" }}
          >
            <div className="metric-cover-title" style={{ color: "#1e1f22" }}>
              Registered Businesses
            </div>
            <div className="metric-cover-text" style={{ color: "#2b2d31" }}>
              Total active business establishments included in the district
              assessment records for {periodLabel}.
            </div>
          </div>
        </div>

        {/* COMPLIANCE */}
        <div
          className="metric metric-hover-card"
          style={{
            position: "relative",
            overflow: "hidden",
            cursor: "help",
            minHeight: 120,
            background: isDark ? "#273832" : "#f0fdf4",
            border: "1.5px solid #4ade80",
          }}
        >
          <div className="lbl">Average Compliance Rate</div>

          <div
            className="val"
            style={{
              color: isDark ? "#86efac" : "#15803d",
            }}
          >
            {avgComp}%
          </div>

          <div
            className="metric-cover"
            style={{ background: "#86efac", color: "#1e1f22" }}
          >
            <div className="metric-cover-title" style={{ color: "#1e1f22" }}>
              Average Compliance Rate
            </div>
            <div className="metric-cover-text" style={{ color: "#2b2d31" }}>
              Mean district performance score comparing actual tax collections
              against ML-predicted revenue targets.
            </div>
          </div>
        </div>
      </div>

      {/* ========================================================
          COLLAPSIBLE DISTRICT DROPDOWN LIST
      ========================================================= */}
      <div
        onMouseEnter={() => setTableHovered(true)}
        onMouseLeave={() => setTableHovered(false)}
        style={{
          background: isDark ? "#383a40" : "#ffffff",
          border: `1px solid ${
            tableHovered
              ? isDark
                ? "#5865f2"
                : "#60a5fa"
              : isDark
              ? "#3f4147"
              : "#e2e8f0"
          }`,
          borderRadius: 12,
          overflow: "hidden",
          marginBottom: 20,
          transition: "border-color 0.18s ease, box-shadow 0.18s ease",
          boxShadow: tableHovered
            ? isDark
              ? "0 4px 14px rgba(0, 0, 0, 0.28)"
              : "0 4px 14px rgba(37, 99, 235, 0.08)"
            : "none",
        }}
      >
        <div
          role="button"
          tabIndex={0}
          aria-expanded={tableOpen}
          onClick={() => setTableOpen((prev) => !prev)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setTableOpen((prev) => !prev);
            }
          }}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            padding: "16px 20px",
            cursor: "pointer",
          }}
        >
          <div>
            <div
              style={{
                fontSize: 15,
                fontWeight: 700,
                color: headingColor,
              }}
            >
              Barangay District Performance Breakdown ({districts.length}{" "}
              Districts)
            </div>
            <div
              style={{
                fontSize: 12.5,
                color: mutedColor,
                marginTop: 2,
              }}
            >
              Click to {tableOpen ? "collapse" : "expand"} the barangay revenue,
              ML target, collection rate, compliance, and risk list
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              flexShrink: 0,
            }}
          >
            {tableOpen && districts.length > 0 && (
              <select
                value={selectedBarangay}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => setSelectedBarangay(e.target.value)}
                style={{
                  padding: "6px 10px",
                  borderRadius: 6,
                  fontSize: 12.5,
                  border: isDark ? "1px solid #3f4147" : "1px solid #cbd5e1",
                  background: isDark ? "#1e1f22" : "#f8fafc",
                  color: isDark ? "#f2f3f5" : "#0f172a",
                  cursor: "pointer",
                }}
              >
                <option value="ALL">
                  All Barangays ({districts.length})
                </option>
                {districts.map((d) => (
                  <option key={d.barangay} value={d.barangay}>
                    {d.barangay}
                  </option>
                ))}
              </select>
            )}

            <span
              style={{
                fontSize: 12,
                fontWeight: 600,
                color: mutedColor,
              }}
            >
              {tableOpen ? "Hide list" : "Show list"}
            </span>

            <ChevronDown
              size={18}
              color={mutedColor}
              style={{
                transform: tableOpen ? "rotate(180deg)" : "rotate(0deg)",
                transition: "transform 0.2s ease",
              }}
            />
          </div>
        </div>

        {tableOpen && (
          <div
            style={{
              borderTop: isDark ? "1px solid #3f4147" : "1px solid #e2e8f0",
              overflowX: "auto",
            }}
          >
            <table>
              <thead>
                <tr>
                  <th>District</th>

                  <th
                    style={{
                      textAlign: "right",
                    }}
                  >
                    Businesses
                  </th>

                  <th
                    style={{
                      textAlign: "right",
                    }}
                  >
                    Actual Revenue
                  </th>

                  <th
                    style={{
                      textAlign: "right",
                    }}
                  >
                    ML Target
                  </th>

                  <th>Collection Rate</th>

                  <th
                    style={{
                      textAlign: "right",
                    }}
                  >
                    Compliance
                  </th>

                  <th
                    style={{
                      textAlign: "center",
                    }}
                  >
                    Risk
                  </th>
                </tr>
              </thead>

              <tbody>
                {visibleDistricts.length === 0 ? (
                  <tr>
                    <td
                      colSpan="7"
                      style={{
                        textAlign: "center",
                        padding: "40px",
                        color: mutedColor,
                      }}
                    >
                      No district data available for this selection.
                    </td>
                  </tr>
                ) : (
                  visibleDistricts.map((d) => {
                    const actual = Number(d.actual_collected || 0);
                    const forecast = Number(d.forecasted_revenue || 0);
                    const performance = Number(d.performance_score || 0);

                    const pct =
                      forecast > 0
                        ? Math.round((actual / forecast) * 100)
                        : 0;

                    const safePct = Math.max(0, Math.min(100, pct));

                    const barColor =
                      safePct >= 90
                        ? "#4ade80"
                        : safePct >= 75
                        ? "#fbbf24"
                        : "#f87171";

                    const compColor =
                      performance >= 85
                        ? isDark
                          ? "#4ade80"
                          : "#16a34a"
                        : performance >= 75
                        ? isDark
                          ? "#fbbf24"
                          : "#d97706"
                        : isDark
                        ? "#f87171"
                        : "#dc2626";

                    const status =
                      d.compliance_status ||
                      (safePct >= 90
                        ? "FULL"
                        : safePct >= 75
                        ? "PARTIAL"
                        : "DELINQUENT");

                    const riskCls =
                      status === "FULL"
                        ? "badge-green"
                        : status === "PARTIAL"
                        ? "badge-amber"
                        : "badge-red";

                    return (
                      <tr key={d.barangay}>
                        {/* DISTRICT */}
                        <td
                          style={{
                            fontWeight: 600,
                          }}
                        >
                          {d.barangay}
                        </td>

                        {/* BUSINESSES */}
                        <td
                          style={{
                            textAlign: "right",
                          }}
                        >
                          {Number(d.businesses || 0).toLocaleString()}
                        </td>

                        {/* ACTUAL REVENUE */}
                        <td
                          style={{
                            textAlign: "right",
                            fontWeight: 600,
                          }}
                        >
                          ₱
                          {actual.toLocaleString(undefined, {
                            minimumFractionDigits: 1,
                            maximumFractionDigits: 1,
                          })}
                        </td>

                        {/* ML TARGET */}
                        <td
                          style={{
                            textAlign: "right",
                            color: mutedColor,
                          }}
                        >
                          ₱
                          {forecast.toLocaleString(undefined, {
                            minimumFractionDigits: 1,
                            maximumFractionDigits: 1,
                          })}
                        </td>

                        {/* COLLECTION RATE */}
                        <td>
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 8,
                            }}
                          >
                            <div
                              style={{
                                flex: 1,
                                height: 6,
                                background: isDark ? "#1e1f22" : "#e2e8f0",
                                borderRadius: 3,
                                overflow: "hidden",
                              }}
                            >
                              <div
                                style={{
                                  height: 6,
                                  width: `${safePct}%`,
                                  background: barColor,
                                  borderRadius: 3,
                                }}
                              />
                            </div>

                            <span
                              style={{
                                fontSize: 12,
                                color: mutedColor,
                                minWidth: 38,
                              }}
                            >
                              {pct}%
                            </span>
                          </div>
                        </td>

                        {/* PERFORMANCE */}
                        <td
                          style={{
                            textAlign: "right",
                            fontWeight: 600,
                            color: compColor,
                          }}
                        >
                          {performance.toFixed(1)}%
                        </td>

                        {/* RISK */}
                        <td
                          style={{
                            textAlign: "center",
                          }}
                        >
                          <span className={`badge ${riskCls}`}>{status}</span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ========================================================
          COLLECTION RATE INTERPRETATION
      ========================================================= */}
      <div className="card">
        <div className="section-title">Collection Rate Interpretation</div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, 1fr)",
            gap: 12,
          }}
        >
          {[
            {
              color: "#4ade80",
              label: "On Target (≥ 90%)",
              desc: "Business tax collection is meeting or exceeding the ML-predicted target.",
            },
            {
              color: "#fbbf24",
              label: "Below Target (75–89%)",
              desc: "Moderate risk — enforcement follow-up recommended for underperforming sectors.",
            },
            {
              color: "#f87171",
              label: "At Risk (< 75%)",
              desc: "High risk — priority audit and field inspection required in this district.",
            },
          ].map((c) => (
            <div
              key={c.label}
              style={{
                display: "flex",
                gap: 10,
                padding: 12,
                background: isDark ? "#2b2d31" : "#f8fafc",
                borderRadius: 10,
                border: isDark ? "1px solid #3f4147" : "1px solid #e2e8f0",
              }}
            >
              <div
                style={{
                  width: 12,
                  height: 12,
                  background: c.color,
                  borderRadius: 3,
                  flexShrink: 0,
                  marginTop: 2,
                }}
              />

              <div>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    color: headingColor,
                    marginBottom: 4,
                  }}
                >
                  {c.label}
                </div>

                <div
                  style={{
                    fontSize: 11,
                    color: mutedColor,
                  }}
                >
                  {c.desc}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}