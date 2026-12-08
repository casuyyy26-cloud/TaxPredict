import { useState, useEffect, useMemo } from "react";
import { ChevronDown } from "lucide-react";
import { useApp } from "../../context/AppContext";
import StatCard from "../../components/ui/StatCard";
import { SkeletonPage } from "../../components/ui/Skeleton";
import {
  formatPesoFromMillions,
  formatPesoExactFromMillions,
  formatCount,
  formatPercent,
} from "../../utils/format";

// /api/districts returns money in millions of pesos (the backend divides by
// 1,000,000). The format helpers turn that into "₱26.4M" with exact tooltips.

function collectionRate(d) {
  const actual = Number(d.actual_collected || 0);
  const forecast = Number(d.forecasted_revenue || 0);
  return forecast > 0 ? Math.round((actual / forecast) * 100) : 0;
}

function riskStatus(d) {
  const pct = Math.max(0, Math.min(100, collectionRate(d)));
  return d.compliance_status || (pct >= 90 ? "FULL" : pct >= 75 ? "PARTIAL" : "DELINQUENT");
}

const RISK_BADGE = { FULL: "badge-green", PARTIAL: "badge-amber", DELINQUENT: "badge-red" };

function rateColor(pct) {
  return pct >= 90 ? "var(--tp-success)" : pct >= 75 ? "var(--tp-warning)" : "var(--tp-danger)";
}

// Compliance scores use their own bands (85 / 75).
function complianceColor(score) {
  const s = Number(score || 0);
  return s >= 85 ? "var(--tp-success)" : s >= 75 ? "var(--tp-warning)" : "var(--tp-danger)";
}

function RateBar({ pct }) {
  const safe = Math.max(0, Math.min(100, pct));
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <div
        style={{
          flex: 1,
          height: 6,
          background: "var(--tp-border)",
          borderRadius: 3,
          overflow: "hidden",
          minWidth: 60,
        }}
      >
        <div style={{ height: 6, width: `${safe}%`, background: rateColor(safe), borderRadius: 3 }} />
      </div>
      <span style={{ fontSize: 12, color: "var(--tp-muted)", minWidth: 38 }} className="tp-num">
        {pct}%
      </span>
    </div>
  );
}

export default function DistrictsPage() {
  const { getAuthHeaders } = useApp();
  const [districts, setDistricts] = useState([]);
  const [years, setYears] = useState([]);
  const [year, setYear] = useState("ALL");
  const [quarter, setQuarter] = useState("ALL");
  const [selectedBarangay, setSelectedBarangay] = useState("ALL");
  const [tableOpen, setTableOpen] = useState(false);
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
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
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
      if (year !== "ALL") params.set("year", year);
      if (quarter !== "ALL") params.set("quarter", quarter);

      const res = await fetch(`${API_URL}/api/districts?${params.toString()}`, {
        headers: getAuthHeaders(),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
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

  const visibleDistricts = useMemo(() => {
    if (selectedBarangay === "ALL") return districts;
    return districts.filter((d) => d.barangay === selectedBarangay);
  }, [districts, selectedBarangay]);

  // ============================================================
  // SUMMARY METRICS (money values are in millions)
  // ============================================================
  const totalMillions = districts.reduce((sum, d) => sum + Number(d.actual_collected || 0), 0);
  const totalTargetMillions = districts.reduce((sum, d) => sum + Number(d.forecasted_revenue || 0), 0);
  const totalBiz = districts.reduce((sum, d) => sum + Number(d.businesses || 0), 0);
  const avgComp = districts.length
    ? districts.reduce((sum, d) => sum + Number(d.performance_score || 0), 0) / districts.length
    : 0;

  let periodLabel = "Overall";
  if (year !== "ALL" && quarter !== "ALL") periodLabel = `${year} ${quarter}`;
  else if (year !== "ALL") periodLabel = `${year} — All Quarters`;
  else if (quarter !== "ALL") periodLabel = `${quarter} — All Years`;

  // ============================================================
  // DETAIL POPUPS FOR THE SUMMARY CARDS
  // ============================================================
  const taxDetails = () => {
    const rows = [...districts].sort((a, b) => Number(b.actual_collected || 0) - Number(a.actual_collected || 0));
    return (
      <>
        <div className="tp-kv">
          <div>
            <div className="k">Collected</div>
            <div className="v" title={formatPesoExactFromMillions(totalMillions)}>
              {formatPesoFromMillions(totalMillions, 2)}
            </div>
          </div>
          <div>
            <div className="k">ML Target</div>
            <div className="v" title={formatPesoExactFromMillions(totalTargetMillions)}>
              {formatPesoFromMillions(totalTargetMillions, 2)}
            </div>
          </div>
          <div>
            <div className="k">Overall Collection Rate</div>
            <div className="v">
              {totalTargetMillions > 0 ? Math.round((totalMillions / totalTargetMillions) * 100) : 0}%
            </div>
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th>Barangay</th>
              <th className="tp-num">Collected</th>
              <th className="tp-num">ML Target</th>
              <th>Collection Rate</th>
              <th className="tp-num">Share of Total</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((d) => {
              const actual = Number(d.actual_collected || 0);
              return (
                <tr key={d.barangay}>
                  <td style={{ fontWeight: 600 }}>{d.barangay}</td>
                  <td className="tp-num" title={formatPesoExactFromMillions(actual)}>
                    {formatPesoExactFromMillions(actual)}
                  </td>
                  <td className="tp-num" title={formatPesoExactFromMillions(d.forecasted_revenue)}>
                    {formatPesoExactFromMillions(d.forecasted_revenue)}
                  </td>
                  <td>
                    <RateBar pct={collectionRate(d)} />
                  </td>
                  <td className="tp-num">
                    {totalMillions > 0 ? formatPercent((actual / totalMillions) * 100) : "0.0%"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </>
    );
  };

  const businessDetails = () => {
    const rows = [...districts].sort((a, b) => Number(b.businesses || 0) - Number(a.businesses || 0));
    return (
      <table>
        <thead>
          <tr>
            <th>Barangay</th>
            <th className="tp-num">Registered Businesses</th>
            <th className="tp-num">Share of Total</th>
            <th className="tp-num">Avg. Tax per Business</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((d) => {
            const biz = Number(d.businesses || 0);
            const perBiz = biz > 0 ? Number(d.actual_collected || 0) / biz : 0;
            return (
              <tr key={d.barangay}>
                <td style={{ fontWeight: 600 }}>{d.barangay}</td>
                <td className="tp-num">{formatCount(biz)}</td>
                <td className="tp-num">{totalBiz > 0 ? formatPercent((biz / totalBiz) * 100) : "0.0%"}</td>
                <td className="tp-num" title={formatPesoExactFromMillions(perBiz)}>
                  {formatPesoFromMillions(perBiz, 2)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    );
  };

  const complianceDetails = () => {
    // Worst first: these are the barangays that need attention.
    const rows = [...districts].sort(
      (a, b) => Number(a.performance_score || 0) - Number(b.performance_score || 0)
    );
    const counts = { FULL: 0, PARTIAL: 0, DELINQUENT: 0 };
    districts.forEach((d) => {
      const s = riskStatus(d);
      counts[s] = (counts[s] || 0) + 1;
    });
    return (
      <>
        <div className="tp-kv">
          <div>
            <div className="k">Full</div>
            <div className="v" style={{ color: "var(--tp-success-text)" }}>{counts.FULL}</div>
          </div>
          <div>
            <div className="k">Partial</div>
            <div className="v" style={{ color: "var(--tp-warning-text)" }}>{counts.PARTIAL}</div>
          </div>
          <div>
            <div className="k">Delinquent</div>
            <div className="v" style={{ color: "var(--tp-danger-text)" }}>{counts.DELINQUENT}</div>
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th>Barangay</th>
              <th className="tp-num">Compliance</th>
              <th>Collection Rate</th>
              <th style={{ textAlign: "center" }}>Risk</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((d) => {
              const status = riskStatus(d);
              return (
                <tr key={d.barangay}>
                  <td style={{ fontWeight: 600 }}>{d.barangay}</td>
                  <td className="tp-num" style={{ fontWeight: 600, color: complianceColor(d.performance_score) }}>
                    {formatPercent(d.performance_score)}
                  </td>
                  <td>
                    <RateBar pct={collectionRate(d)} />
                  </td>
                  <td style={{ textAlign: "center" }}>
                    <span className={`badge ${RISK_BADGE[status] || "badge-gray"}`}>{status}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </>
    );
  };

  if (loading) {
    return <SkeletonPage cards={3} rows={8} />;
  }

  return (
    <div>
      {/* ========================================================
          FILTERS
      ========================================================= */}
      <div style={{ display: "flex", alignItems: "center", gap: 32, marginBottom: 18, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <label htmlFor="district-year" style={{ fontWeight: 600, color: "var(--tp-text)" }}>
            Year:
          </label>
          <select
            id="district-year"
            value={year}
            onChange={(e) => setYear(e.target.value)}
            style={{ padding: "8px 12px", minWidth: 130, width: "auto", fontWeight: 500, cursor: "pointer" }}
          >
            <option value="ALL">Overall</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }} role="group" aria-label="Quarter">
          <span style={{ fontWeight: 600, color: "var(--tp-text)" }}>Quarter:</span>
          {["ALL", "Q1", "Q2", "Q3", "Q4"].map((q) => {
            const active = quarter === q;
            return (
              <button
                key={q}
                type="button"
                aria-pressed={active}
                onClick={() => setQuarter(q)}
                style={{
                  padding: "8px 14px",
                  borderRadius: 6,
                  border: "1px solid var(--tp-border-input)",
                  background: active ? "var(--tp-accent)" : "var(--tp-control)",
                  color: active ? "var(--tp-on-accent)" : "var(--tp-text-2)",
                  fontWeight: 600,
                }}
              >
                {q === "ALL" ? "All" : q}
              </button>
            );
          })}
        </div>
      </div>

      <div style={{ marginBottom: 20, color: "var(--tp-muted)", fontSize: 14 }}>
        Showing district analytics for <strong style={{ color: "var(--tp-text)" }}>{periodLabel}</strong>
      </div>

      {/* ========================================================
          SUMMARY CARDS (click for a breakdown)
      ========================================================= */}
      <div className="grid-3" style={{ marginBottom: 20 }}>
        <StatCard
          tone="blue"
          label="Total Business Tax"
          value={formatPesoFromMillions(totalMillions)}
          valueTitle={formatPesoExactFromMillions(totalMillions)}
          hint={`Actual tax collected across all barangays, ${periodLabel}`}
          detailsTitle="Business Tax by Barangay"
          detailsSubtitle={`Actual collections against ML targets · ${periodLabel}`}
          details={taxDetails}
        />
        <StatCard
          tone="indigo"
          label="Total Registered Businesses"
          value={formatCount(totalBiz)}
          hint={`Active establishments in the assessment records, ${periodLabel}`}
          detailsTitle="Registered Businesses by Barangay"
          detailsSubtitle={periodLabel}
          details={businessDetails}
          modalSize="md"
        />
        <StatCard
          tone="green"
          label="Average Compliance Rate"
          value={formatPercent(avgComp)}
          hint="Mean performance score: actual collections vs. ML targets"
          detailsTitle="Compliance by Barangay"
          detailsSubtitle={`Lowest compliance first · ${periodLabel}`}
          details={complianceDetails}
        />
      </div>

      {/* ========================================================
          COLLAPSIBLE DISTRICT TABLE
      ========================================================= */}
      <div
        className="card"
        style={{ padding: 0, overflow: "hidden", marginBottom: 20 }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            padding: "16px 20px",
          }}
        >
          <button
            type="button"
            aria-expanded={tableOpen}
            onClick={() => setTableOpen((prev) => !prev)}
            style={{
              flex: 1,
              border: "none",
              background: "transparent",
              padding: 0,
              textAlign: "left",
              display: "block",
            }}
          >
            <div style={{ fontSize: 15, fontWeight: 700, color: "var(--tp-text)" }}>
              Barangay District Performance Breakdown ({districts.length} Districts)
            </div>
            <div style={{ fontSize: 12.5, color: "var(--tp-muted)", marginTop: 2, fontWeight: 400 }}>
              Click to {tableOpen ? "collapse" : "expand"} the barangay revenue, ML target, collection rate,
              compliance, and risk list
            </div>
          </button>

          <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
            {tableOpen && districts.length > 0 && (
              <select
                aria-label="Filter by barangay"
                value={selectedBarangay}
                onChange={(e) => setSelectedBarangay(e.target.value)}
                style={{ padding: "6px 10px", fontSize: 12.5, width: "auto", cursor: "pointer" }}
              >
                <option value="ALL">All Barangays ({districts.length})</option>
                {districts.map((d) => (
                  <option key={d.barangay} value={d.barangay}>
                    {d.barangay}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => setTableOpen((prev) => !prev)}
              aria-label={tableOpen ? "Hide list" : "Show list"}
              style={{ border: "none", background: "transparent", color: "var(--tp-muted)", fontSize: 12, fontWeight: 600 }}
            >
              {tableOpen ? "Hide list" : "Show list"}
              <ChevronDown
                size={18}
                style={{ transform: tableOpen ? "rotate(180deg)" : "none", transition: "transform 0.2s ease" }}
              />
            </button>
          </div>
        </div>

        {tableOpen && (
          <div style={{ borderTop: "1px solid var(--tp-border)", overflowX: "auto" }}>
            <table>
              <thead>
                <tr>
                  <th>District</th>
                  <th className="tp-num">Businesses</th>
                  <th className="tp-num">Actual Revenue</th>
                  <th className="tp-num">ML Target</th>
                  <th>Collection Rate</th>
                  <th className="tp-num">Compliance</th>
                  <th style={{ textAlign: "center" }}>Risk</th>
                </tr>
              </thead>
              <tbody>
                {visibleDistricts.length === 0 ? (
                  <tr>
                    <td colSpan="7" style={{ textAlign: "center", padding: 40, color: "var(--tp-muted)" }}>
                      No district data available for this selection.
                    </td>
                  </tr>
                ) : (
                  visibleDistricts.map((d) => {
                    const actual = Number(d.actual_collected || 0);
                    const forecast = Number(d.forecasted_revenue || 0);
                    const performance = Number(d.performance_score || 0);
                    const status = riskStatus(d);
                    const compColor = complianceColor(performance);

                    return (
                      <tr key={d.barangay}>
                        <td style={{ fontWeight: 600 }}>{d.barangay}</td>
                        <td className="tp-num">{formatCount(d.businesses)}</td>
                        <td className="tp-num" style={{ fontWeight: 600 }} title={formatPesoExactFromMillions(actual)}>
                          {formatPesoFromMillions(actual)}
                        </td>
                        <td className="tp-num" style={{ color: "var(--tp-muted)" }} title={formatPesoExactFromMillions(forecast)}>
                          {formatPesoFromMillions(forecast)}
                        </td>
                        <td>
                          <RateBar pct={collectionRate(d)} />
                        </td>
                        <td className="tp-num" style={{ fontWeight: 600, color: compColor }}>
                          {formatPercent(performance)}
                        </td>
                        <td style={{ textAlign: "center" }}>
                          <span className={`badge ${RISK_BADGE[status] || "badge-gray"}`}>{status}</span>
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
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
          {[
            {
              color: "var(--tp-success)",
              label: "On Target (≥ 90%)",
              desc: "Business tax collection is meeting or exceeding the ML-predicted target.",
            },
            {
              color: "var(--tp-warning)",
              label: "Below Target (75–89%)",
              desc: "Moderate risk — enforcement follow-up recommended for underperforming sectors.",
            },
            {
              color: "var(--tp-danger)",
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
                background: "var(--tp-surface-2)",
                borderRadius: 10,
                border: "1px solid var(--tp-border)",
              }}
            >
              <div style={{ width: 12, height: 12, background: c.color, borderRadius: 3, flexShrink: 0, marginTop: 2 }} />
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: "var(--tp-text)", marginBottom: 4 }}>{c.label}</div>
                <div style={{ fontSize: 11, color: "var(--tp-muted)" }}>{c.desc}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
