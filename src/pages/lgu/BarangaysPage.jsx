import { useState, useEffect } from "react";
import { useApp } from "../../context/AppContext";

export default function DistrictsPage() {
  const { getAuthHeaders } = useApp();
  const [districts, setDistricts] = useState([]);
  const [years, setYears] = useState([]);
  const [year, setYear] = useState("ALL");
  const [quarter, setQuarter] = useState("ALL");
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
  //
  // The backend should aggregate data from predictions.
  //
  // Supported combinations:
  //
  // /api/districts
  // /api/districts?quarter=Q1
  // /api/districts?year=2026
  // /api/districts?year=2026&quarter=Q2
  //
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
    } catch (err) {
      console.error("District fetch error:", err);
      setDistricts([]);
    } finally {
      setLoading(false);
    }
  };

  // ============================================================
  // INITIAL LOAD
  // ============================================================
  useEffect(() => {
    fetchYears();
  }, []);

  // ============================================================
  // RELOAD DISTRICT DATA WHEN FILTERS CHANGE
  // ============================================================
  useEffect(() => {
    fetchDistricts();
  }, [year, quarter]);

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
          (sum, d) =>
            sum + Number(d.performance_score || 0),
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

  // ============================================================
  // LOADING
  // ============================================================

  if (loading) {
    return (
      <div
        style={{
          padding: "30px",
          color: "#64748b",
        }}
      >
        Loading district analytics…
      </div>
    );
  }

  // ============================================================
  // RENDER
  // ============================================================

  return (
    <>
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
              color: "#0f172a",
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
              border: "1px solid #cbd5e1",
              background: "#ffffff",
              color: "#0f172a",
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
              color: "#0f172a",
            }}
          >
            Quarter:
          </label>

          {["ALL", "Q1", "Q2", "Q3", "Q4"].map((q) => {
            const label = q === "ALL" ? "All" : q;

            return (
              <button
                key={q}
                onClick={() => setQuarter(q)}
                style={{
                  padding: "8px 14px",
                  borderRadius: 6,
                  border: "1px solid #cbd5e1",
                  background:
                    quarter === q
                      ? "#2563eb"
                      : "#f8fafc",
                  color:
                    quarter === q
                      ? "#ffffff"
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
          color: "#64748b",
          fontSize: 14,
        }}
      >
        Showing district analytics for{" "}
        <strong style={{ color: "#0f172a" }}>
          {periodLabel}
        </strong>
      </div>

      {/* ========================================================
          SUMMARY METRICS
      ========================================================= */}

      <div
        className="grid-3"
        style={{
          marginBottom: 20,
        }}
      >
        {/* TOTAL BUSINESS TAX */}

        <div className="metric">
          <div className="lbl">
            Total Business Tax
          </div>

          <div
            className="val"
            style={{
              color: "#2563eb",
            }}
          >
            ₱{total.toFixed(1)}M
          </div>
        </div>

        {/* REGISTERED BUSINESSES */}

        <div className="metric">
          <div className="lbl">
            Total Registered Businesses
          </div>

          <div className="val">
            {totalBiz.toLocaleString()}
          </div>
        </div>

        {/* COMPLIANCE */}

        <div className="metric">
          <div className="lbl">
            Average Compliance Rate
          </div>

          <div
            className="val"
            style={{
              color: "#16a34a",
            }}
          >
            {avgComp}%
          </div>
        </div>
      </div>

      {/* ========================================================
          DISTRICT TABLE
      ========================================================= */}

      <div
        className="card"
        style={{
          padding: 0,
          overflow: "hidden",
          marginBottom: 20,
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
            {districts.length === 0 ? (
              <tr>
                <td
                  colSpan="7"
                  style={{
                    textAlign: "center",
                    padding: "40px",
                    color: "#64748b",
                  }}
                >
                  No district data available for
                  this selection.
                </td>
              </tr>
            ) : (
              districts.map((d) => {
                const actual = Number(
                  d.actual_collected || 0
                );

                const forecast = Number(
                  d.forecasted_revenue || 0
                );

                const performance = Number(
                  d.performance_score || 0
                );

                const pct =
                  forecast > 0
                    ? Math.round(
                        (actual / forecast) * 100
                      )
                    : 0;

                const safePct = Math.max(
                  0,
                  Math.min(100, pct)
                );

                const barColor =
                  safePct >= 90
                    ? "#4ade80"
                    : safePct >= 75
                    ? "#fbbf24"
                    : "#f87171";

                const compColor =
                  performance >= 85
                    ? "#16a34a"
                    : performance >= 75
                    ? "#d97706"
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
                      {Number(
                        d.businesses || 0
                      ).toLocaleString()}
                    </td>

                    {/* ACTUAL REVENUE */}

                    <td
                      style={{
                        textAlign: "right",
                        fontWeight: 600,
                      }}
                    >
                      ₱
                      {actual.toLocaleString(
                        undefined,
                        {
                          minimumFractionDigits: 1,
                          maximumFractionDigits: 1,
                        }
                      )}
                    </td>

                    {/* ML TARGET */}

                    <td
                      style={{
                        textAlign: "right",
                        color: "#64748b",
                      }}
                    >
                      ₱
                      {forecast.toLocaleString(
                        undefined,
                        {
                          minimumFractionDigits: 1,
                          maximumFractionDigits: 1,
                        }
                      )}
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
                            background:
                              "#e2e8f0",
                            borderRadius: 3,
                            overflow: "hidden",
                          }}
                        >
                          <div
                            style={{
                              height: 6,
                              width: `${safePct}%`,
                              background:
                                barColor,
                              borderRadius: 3,
                            }}
                          />
                        </div>

                        <span
                          style={{
                            fontSize: 12,
                            color: "#64748b",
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
                      <span
                        className={`badge ${riskCls}`}
                      >
                        {status}
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* ========================================================
          COLLECTION RATE INTERPRETATION
      ========================================================= */}

      <div className="card">
        <div className="section-title">
          Collection Rate Interpretation
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns:
              "repeat(3, 1fr)",
            gap: 12,
          }}
        >
          {[
            {
              color: "#4ade80",
              label: "On Target (≥ 90%)",
              desc:
                "Business tax collection is meeting or exceeding the ML-predicted target.",
            },
            {
              color: "#fbbf24",
              label: "Below Target (75–89%)",
              desc:
                "Moderate risk — enforcement follow-up recommended for underperforming sectors.",
            },
            {
              color: "#f87171",
              label: "At Risk (< 75%)",
              desc:
                "High risk — priority audit and field inspection required in this district.",
            },
          ].map((c) => (
            <div
              key={c.label}
              style={{
                display: "flex",
                gap: 10,
                padding: 12,
                background: "#f8fafc",
                borderRadius: 10,
                border:
                  "1px solid #e2e8f0",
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
                    color: "#0f172a",
                    marginBottom: 4,
                  }}
                >
                  {c.label}
                </div>

                <div
                  style={{
                    fontSize: 11,
                    color: "#64748b",
                  }}
                >
                  {c.desc}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}