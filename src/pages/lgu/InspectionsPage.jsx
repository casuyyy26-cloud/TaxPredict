import { useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ClipboardCheck, StickyNote } from "lucide-react";
import { API_URL, authHeaders } from "../../context/AppContext";
import { usePredictions, useApiData, yearsOf } from "../../data/api";
import { usePeriod, matchesPeriod, periodLabel } from "../../hooks/usePeriod";
import { displayBarangay } from "../../utils/barangay";
import { formatPeso, formatPesoCompact, formatCount } from "../../utils/format";
import PeriodFilter from "../../components/ui/PeriodFilter";
import DataTable from "../../components/ui/DataTable";
import StatCard from "../../components/ui/StatCard";
import Modal from "../../components/ui/Modal";
import { SkeletonPage } from "../../components/ui/Skeleton";
import { InlineAlert, useFeedback } from "../../components/ui/Feedback";

export const INSPECTION_STATUS = {
  NOT_VISITED: { label: "Not visited", badge: "badge-gray" },
  VISITED_PAID: { label: "Visited – paid", badge: "badge-green" },
  VISITED_WILL_PAY: { label: "Visited – will pay", badge: "badge-blue" },
  VISITED_REFUSED: { label: "Visited – refused", badge: "badge-red" },
  CLOSED: { label: "Business closed", badge: "badge-amber" },
  NOT_FOUND: { label: "Not found", badge: "badge-amber" },
};

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
export const inspectionKey = (r) => `${r.business_id}|${r.year}|${String(r.quarter).toUpperCase()}`;

// Follow-up for businesses with a tax gap: field staff record each visit's
// outcome and notes here instead of on paper. Every change is logged.
export default function InspectionsPage() {
  const { toast } = useFeedback();
  const location = useLocation();
  const { rows: predictions, loading, error } = usePredictions();
  const inspectionsRes = useApiData("/api/inspections");
  const period = usePeriod();
  const [statusFilter, setStatusFilter] = useState("OPEN");
  const [barangay, setBarangay] = useState("ALL");
  const [overrides, setOverrides] = useState({}); // saved this session, before the list reloads
  const [editing, setEditing] = useState(null);
  const [notesDraft, setNotesDraft] = useState("");
  const [saving, setSaving] = useState(false);

  const years = useMemo(() => yearsOf(predictions), [predictions]);
  const saved = useMemo(() => {
    const map = {};
    (inspectionsRes.data?.inspections || []).forEach((i) => {
      map[inspectionKey(i)] = i;
    });
    return { ...map, ...overrides };
  }, [inspectionsRes.data, overrides]);

  const candidates = useMemo(
    () =>
      predictions
        .filter((r) => matchesPeriod(r, period.year, period.quarter) && num(r.actual_tax_gap) > 0)
        .map((r) => {
          const i = saved[inspectionKey(r)];
          return {
            ...r,
            key: inspectionKey(r),
            gap: num(r.actual_tax_gap),
            status: i?.status || "NOT_VISITED",
            notes: i?.notes || "",
            updatedBy: i?.updated_by || "",
            updatedAt: i?.updated_at || "",
          };
        }),
    [predictions, period.year, period.quarter, saved]
  );

  const barangays = useMemo(() => [...new Set(candidates.map((r) => r.barangay))].sort(), [candidates]);
  const shown = candidates.filter(
    (r) =>
      (barangay === "ALL" || r.barangay === barangay) &&
      (statusFilter === "ALL" ||
        (statusFilter === "OPEN" ? ["NOT_VISITED", "VISITED_WILL_PAY"].includes(r.status) : r.status === statusFilter))
  );

  const counts = useMemo(() => {
    const c = { total: candidates.length, visited: 0, notVisited: 0, paid: 0, gap: 0, openGap: 0 };
    candidates.forEach((r) => {
      c.gap += r.gap;
      if (r.status === "NOT_VISITED") c.notVisited += 1;
      else c.visited += 1;
      if (r.status === "VISITED_PAID") c.paid += 1;
      if (["NOT_VISITED", "VISITED_WILL_PAY"].includes(r.status)) c.openGap += r.gap;
    });
    return c;
  }, [candidates]);

  async function save(row, status, notes) {
    setSaving(true);
    try {
      const res = await fetch(`${API_URL}/api/inspections`, {
        method: "PUT",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ business_id: row.business_id, year: row.year, quarter: row.quarter, status, notes }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "The update could not be saved.");
      setOverrides((o) => ({ ...o, [row.key]: data.inspection }));
      inspectionsRes.reload(); // so Business Lookup and later visits see it too
      toast.success(`${row.business_id}: ${INSPECTION_STATUS[status].label.toLowerCase()}.`);
      return true;
    } catch (err) {
      toast.error(err instanceof TypeError ? "Could not reach the server. The update was not saved." : err.message);
      return false;
    } finally {
      setSaving(false);
    }
  }

  const label = periodLabel(period.year, period.quarter);

  return (
    <div>
      <PeriodFilter years={years} year={period.year} quarter={period.quarter} onYear={period.setYear} onQuarter={period.setQuarter}>
        Businesses with a tax gap in <strong style={{ color: "var(--tp-text)" }}>{label}</strong>
      </PeriodFilter>

      {(error || inspectionsRes.error) && (
        <InlineAlert type="error" style={{ marginBottom: 16 }}>
          {error || `Saved inspection results could not be loaded: ${inspectionsRes.error}`}
        </InlineAlert>
      )}

      {loading || (inspectionsRes.loading && !inspectionsRes.data) ? (
        <SkeletonPage cards={4} rows={8} />
      ) : (
        <>
          <div className="grid-4" style={{ marginBottom: 20 }}>
            <StatCard tone="slate" label="To Inspect" value={formatCount(counts.total)} hint={`Businesses with a tax gap, ${label}`} />
            <StatCard tone="amber" label="Not Yet Visited" value={formatCount(counts.notVisited)} hint={`${counts.total ? Math.floor((counts.notVisited / counts.total) * 100) : 0}% of the list`} />
            <StatCard tone="green" label="Visited" value={formatCount(counts.visited)} hint={`${formatCount(counts.paid)} paid during or after the visit`} />
            <StatCard tone="red" label="Open Tax Gap" value={formatPesoCompact(counts.openGap)} valueTitle={formatPeso(counts.openGap)} hint="Gap of businesses not visited or promising to pay" />
          </div>

          <div className="card">
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
              <ClipboardCheck size={18} color="var(--tp-accent-text)" />
              <div className="section-title" style={{ margin: 0 }}>Inspection List</div>
            </div>
            <div style={{ fontSize: 12.5, color: "var(--tp-muted)", marginBottom: 14 }}>
              Set each business's visit result as you go. The printable checklist is on{" "}
              <Link to={{ pathname: "/reports", search: location.search }}>Reports &amp; Export</Link>.
            </div>
            <DataTable
              rows={shown}
              rowKey="key"
              searchKeys={["business_id", "barangay", "business_category", "notes"]}
              searchPlaceholder="Search business, barangay, notes…"
              defaultSort={{ key: "gap", dir: "desc" }}
              emptyText={statusFilter === "OPEN" ? "Every business on this list has been followed up." : "No business matches these filters."}
              toolbar={
                <>
                  <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} style={{ width: "auto" }} aria-label="Filter by result">
                    <option value="OPEN">Still open</option>
                    <option value="ALL">All results</option>
                    {Object.entries(INSPECTION_STATUS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                  <select value={barangay} onChange={(e) => setBarangay(e.target.value)} style={{ width: "auto" }} aria-label="Filter by barangay">
                    <option value="ALL">All barangays</option>
                    {barangays.map((b) => (
                      <option key={b} value={b}>
                        {displayBarangay(b)}
                      </option>
                    ))}
                  </select>
                </>
              }
              columns={[
                {
                  key: "business_id",
                  label: "Business",
                  render: (r) => (
                    <Link to={{ pathname: `/business/${encodeURIComponent(r.business_id)}`, search: location.search }} style={{ fontWeight: 600 }}>
                      {r.business_id}
                    </Link>
                  ),
                },
                { key: "barangay", label: "Barangay", render: (r) => displayBarangay(r.barangay) },
                { key: "business_category", label: "Category" },
                { key: "period", label: "Period", sortValue: (r) => `${r.year}-${r.quarter}`, render: (r) => `${r.quarter} ${r.year}` },
                { key: "gap", label: "Tax Gap", num: true, render: (r) => formatPeso(r.gap), style: () => ({ color: "var(--tp-danger-text)", fontWeight: 600 }) },
                {
                  key: "status",
                  label: "Result",
                  sortValue: (r) => Object.keys(INSPECTION_STATUS).indexOf(r.status),
                  render: (r) => (
                    <select
                      value={r.status}
                      disabled={saving}
                      onChange={(e) => save(r, e.target.value, r.notes)}
                      aria-label={`Visit result for ${r.business_id}`}
                      style={{ width: "auto", padding: "4px 8px", fontSize: 12.5 }}
                    >
                      {Object.entries(INSPECTION_STATUS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                  ),
                },
                {
                  key: "notes",
                  label: "Notes",
                  sortable: false,
                  render: (r) => (
                    <button
                      type="button"
                      className="btn-sm"
                      onClick={() => {
                        setEditing(r);
                        setNotesDraft(r.notes);
                      }}
                      title={r.notes || "Add notes"}
                      style={{ maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", display: "inline-flex", gap: 5 }}
                    >
                      <StickyNote size={13} /> {r.notes ? r.notes : "Add"}
                    </button>
                  ),
                },
                {
                  key: "updatedAt",
                  label: "Last Update",
                  render: (r) =>
                    r.updatedAt ? (
                      <span style={{ fontSize: 12, color: "var(--tp-muted)" }}>
                        {r.updatedBy} · {new Date(r.updatedAt).toLocaleDateString("en-PH", { month: "short", day: "numeric" })}
                      </span>
                    ) : (
                      "—"
                    ),
                },
              ]}
            />
          </div>
        </>
      )}

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing ? `Notes — ${editing.business_id}` : ""}
        subtitle={editing ? `${displayBarangay(editing.barangay)} · ${editing.quarter} ${editing.year} · gap ${formatPeso(editing.gap)}` : ""}
        size="sm"
        footer={
          <>
            <button type="button" onClick={() => setEditing(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={saving}
              onClick={async () => {
                if (await save(editing, editing.status, notesDraft)) setEditing(null);
              }}
            >
              {saving ? "Saving…" : "Save notes"}
            </button>
          </>
        }
      >
        <textarea
          value={notesDraft}
          onChange={(e) => setNotesDraft(e.target.value)}
          maxLength={1000}
          rows={5}
          placeholder="What was found during the visit, promised payment date, contact person…"
          style={{ width: "100%", resize: "vertical" }}
        />
      </Modal>
    </div>
  );
}
