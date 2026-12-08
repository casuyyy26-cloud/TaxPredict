import { useState } from "react";
import { ChevronDown } from "lucide-react";
import StatCard from "../../components/ui/StatCard";
import { SkeletonPage } from "../../components/ui/Skeleton";
import { InlineAlert } from "../../components/ui/Feedback";
import PeriodFilter from "../../components/ui/PeriodFilter";
import DataTable from "../../components/ui/DataTable";
import { useApiData, useBusinesses, yearsOf } from "../../data/api";
import { usePeriod, periodLabel as describePeriod } from "../../hooks/usePeriod";
import { displayBarangay } from "../../utils/barangay";
import { useOpenBarangay } from "../../hooks/useOpenBarangay";
import {
  formatPesoFromMillions,
  formatPesoExactFromMillions,
  formatCount,
  formatPercent,
} from "../../utils/format";

// /api/districts returns money in millions of pesos (the backend divides by
// 1,000,000). The format helpers turn that into "₱26.4M" with exact tooltips.

// Collection rate = collected / tax due (assessment), as in the paper.
function collectionRate(d) {
  const actual = Number(d.actual_collected || 0);
  const due = Number(d.tax_due || 0);
  return due > 0 ? Math.round((actual / due) * 100) : 0;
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
  const { year, quarter, setYear, setQuarter } = usePeriod();
  const openBarangay = useOpenBarangay();
  const [tableOpen, setTableOpen] = useState(false);

  const businesses = useBusinesses();
  const years = yearsOf(businesses.rows);

  const params = new URLSearchParams({ page: "1", limit: "1000" });
  if (year !== "ALL") params.set("year", year);
  if (quarter !== "ALL") params.set("quarter", quarter);
  const districtsRes = useApiData(`/api/districts?${params.toString()}`);
  const districts = districtsRes.data?.rows || [];
  const loading = districtsRes.loading && !districtsRes.data;
  const loadError = districtsRes.error;

  const openRow = (d) => openBarangay(d.barangay);
  const rowTitle = (d) => `Open ${displayBarangay(d.barangay)} profile`;
  const num = (v) => Number(v || 0);

  // ============================================================
  // SUMMARY METRICS (money values are in millions)
  // ============================================================
  const totalMillions = districts.reduce((sum, d) => sum + Number(d.actual_collected || 0), 0);
  const totalTargetMillions = districts.reduce((sum, d) => sum + Number(d.forecasted_revenue || 0), 0);
  const totalBiz = districts.reduce((sum, d) => sum + Number(d.businesses || 0), 0);
  const avgComp = districts.length
    ? districts.reduce((sum, d) => sum + Number(d.performance_score || 0), 0) / districts.length
    : 0;

  const periodLabel = describePeriod(year, quarter);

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
        <DataTable
          rows={districts}
          rowKey="barangay"
          searchKeys={["barangay"]}
          searchPlaceholder="Search barangay…"
          defaultSort={{ key: "actual_collected", dir: "desc" }}
          onRowClick={openRow}
          rowTitle={rowTitle}
          columns={[
            { key: "barangay", label: "Barangay", bold: true, render: (d) => displayBarangay(d.barangay) },
            { key: "actual_collected", label: "Collected", num: true, sortValue: (d) => num(d.actual_collected), render: (d) => formatPesoExactFromMillions(d.actual_collected) },
            { key: "forecasted_revenue", label: "ML Target", num: true, sortValue: (d) => num(d.forecasted_revenue), render: (d) => formatPesoExactFromMillions(d.forecasted_revenue) },
            { key: "rate", label: "Collection Rate", sortValue: collectionRate, render: (d) => <RateBar pct={collectionRate(d)} /> },
            {
              key: "share",
              label: "Share of Total",
              num: true,
              sortValue: (d) => num(d.actual_collected),
              render: (d) => (totalMillions > 0 ? formatPercent((num(d.actual_collected) / totalMillions) * 100) : "0.0%"),
            },
          ]}
        />
      </>
    );
  };

  const businessDetails = () => (
    <DataTable
      rows={districts}
      rowKey="barangay"
      searchKeys={["barangay"]}
      searchPlaceholder="Search barangay…"
      defaultSort={{ key: "businesses", dir: "desc" }}
      onRowClick={openRow}
      rowTitle={rowTitle}
      columns={[
        { key: "barangay", label: "Barangay", bold: true, render: (d) => displayBarangay(d.barangay) },
        { key: "businesses", label: "Registered Businesses", num: true, sortValue: (d) => num(d.businesses), render: (d) => formatCount(d.businesses) },
        {
          key: "share",
          label: "Share of Total",
          num: true,
          sortValue: (d) => num(d.businesses),
          render: (d) => (totalBiz > 0 ? formatPercent((num(d.businesses) / totalBiz) * 100) : "0.0%"),
        },
        {
          key: "perBiz",
          label: "Avg. Tax per Business",
          num: true,
          sortValue: (d) => (num(d.businesses) > 0 ? num(d.actual_collected) / num(d.businesses) : 0),
          render: (d) => formatPesoFromMillions(num(d.businesses) > 0 ? num(d.actual_collected) / num(d.businesses) : 0, 2),
        },
      ]}
    />
  );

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
        <DataTable
          rows={districts}
          rowKey="barangay"
          searchKeys={["barangay"]}
          searchPlaceholder="Search barangay…"
          defaultSort={{ key: "performance_score", dir: "asc" }}
          onRowClick={openRow}
          rowTitle={rowTitle}
          columns={[
            { key: "barangay", label: "Barangay", bold: true, render: (d) => displayBarangay(d.barangay) },
            {
              key: "performance_score",
              label: "Compliance",
              num: true,
              sortValue: (d) => num(d.performance_score),
              style: (d) => ({ fontWeight: 600, color: complianceColor(d.performance_score) }),
              render: (d) => formatPercent(d.performance_score),
            },
            { key: "rate", label: "Collection Rate", sortValue: collectionRate, render: (d) => <RateBar pct={collectionRate(d)} /> },
            {
              key: "risk",
              label: "Risk",
              align: "center",
              sortValue: (d) => ["DELINQUENT", "PARTIAL", "FULL"].indexOf(riskStatus(d)),
              render: (d) => <span className={`badge ${RISK_BADGE[riskStatus(d)] || "badge-gray"}`}>{riskStatus(d)}</span>,
            },
          ]}
        />
      </>
    );
  };

  const filters = (
    <PeriodFilter years={years} year={year} quarter={quarter} onYear={setYear} onQuarter={setQuarter}>
      Showing <strong style={{ color: "var(--tp-text)" }}>{periodLabel}</strong>
    </PeriodFilter>
  );

  if (loading) {
    return (
      <div>
        {filters}
        <SkeletonPage cards={3} rows={8} />
      </div>
    );
  }

  return (
    <div>
      {filters}

      {loadError && (
        <InlineAlert type="error" style={{ marginBottom: 16 }}>
          District data could not be loaded: {loadError}{" "}
          <button type="button" onClick={districtsRes.reload} style={{ marginLeft: 6, padding: "2px 10px", fontSize: 12 }}>
            Try again
          </button>
        </InlineAlert>
      )}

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
              Click to {tableOpen ? "collapse" : "expand"} the barangay list. Sort by any column, search, or
              click a barangay for its full profile.
            </div>
          </button>

          <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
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
          <div style={{ borderTop: "1px solid var(--tp-border)", padding: "14px 20px 6px" }}>
            <DataTable
              rows={districts}
              rowKey="barangay"
              searchKeys={["barangay"]}
              searchPlaceholder="Search barangay…"
              defaultSort={{ key: "actual_collected", dir: "desc" }}
              onRowClick={openRow}
              rowTitle={rowTitle}
              emptyText="No district data available for this selection."
              columns={[
                { key: "barangay", label: "District", bold: true, render: (d) => displayBarangay(d.barangay) },
                { key: "businesses", label: "Businesses", num: true, sortValue: (d) => num(d.businesses), render: (d) => formatCount(d.businesses) },
                {
                  key: "actual_collected",
                  label: "Actual Revenue",
                  num: true,
                  sortValue: (d) => num(d.actual_collected),
                  style: () => ({ fontWeight: 600 }),
                  render: (d) => <span title={formatPesoExactFromMillions(d.actual_collected)}>{formatPesoFromMillions(d.actual_collected)}</span>,
                },
                {
                  key: "forecasted_revenue",
                  label: "ML Target",
                  num: true,
                  sortValue: (d) => num(d.forecasted_revenue),
                  style: () => ({ color: "var(--tp-muted)" }),
                  render: (d) => <span title={formatPesoExactFromMillions(d.forecasted_revenue)}>{formatPesoFromMillions(d.forecasted_revenue)}</span>,
                },
                { key: "rate", label: "Collection Rate", sortValue: collectionRate, render: (d) => <RateBar pct={collectionRate(d)} /> },
                {
                  key: "performance_score",
                  label: "Compliance",
                  num: true,
                  sortValue: (d) => num(d.performance_score),
                  style: (d) => ({ fontWeight: 600, color: complianceColor(d.performance_score) }),
                  render: (d) => formatPercent(d.performance_score),
                },
                {
                  key: "risk",
                  label: "Risk",
                  align: "center",
                  sortValue: (d) => ["DELINQUENT", "PARTIAL", "FULL"].indexOf(riskStatus(d)),
                  render: (d) => <span className={`badge ${RISK_BADGE[riskStatus(d)] || "badge-gray"}`}>{riskStatus(d)}</span>,
                },
              ]}
            />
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
