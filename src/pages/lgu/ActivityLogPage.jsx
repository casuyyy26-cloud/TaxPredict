import { useMemo, useState } from "react";
import { RefreshCw, Download } from "lucide-react";
import { useApiData } from "../../data/api";
import DataTable from "../../components/ui/DataTable";
import { SkeletonTable } from "../../components/ui/Skeleton";
import { InlineAlert } from "../../components/ui/Feedback";
import { downloadCsv } from "../../utils/exportFile";

const ACTION_TONE = {
  "Signed in": "badge-gray",
  "Failed sign-in": "badge-amber",
  "Sign-in blocked": "badge-red",
  "Created account": "badge-blue",
  "Updated account": "badge-blue",
  "Removed account": "badge-red",
  "Changed own password": "badge-blue",
  "Uploaded data": "badge-green",
  "Deleted business record": "badge-red",
  "Generated predictions": "badge-green",
};

const ROLE_LABEL = { head_of_office: "Head of Office", personnel: "Personnel", viewer: "Viewer" };

const formatWhen = (iso) =>
  iso
    ? new Date(iso).toLocaleString("en-PH", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "—";

// Who did what and when: sign-ins, account changes, uploads, predictions.
// Head of Office only.
export default function ActivityLogPage() {
  const { data, loading, error, reload } = useApiData("/api/activity?limit=1000");
  const [action, setAction] = useState("ALL");

  const entries = useMemo(() => data?.entries || [], [data]);
  const actions = useMemo(() => [...new Set(entries.map((e) => e.action))].sort(), [entries]);
  const shown = useMemo(
    () => (action === "ALL" ? entries : entries.filter((e) => e.action === action)),
    [entries, action]
  );

  const exportLog = () =>
    downloadCsv(
      `TaxPredict_Activity_Log_${new Date().toISOString().slice(0, 10)}.csv`,
      ["When", "Who", "Role", "Action", "Details"],
      shown.map((e) => [formatWhen(e.occurred_at), e.actor, ROLE_LABEL[e.role] || e.role || "", e.action, e.details || ""])
    );

  return (
    <div className="card">
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <div className="section-title" style={{ marginBottom: 4 }}>Activity Log</div>
          <div style={{ fontSize: 13, color: "var(--tp-muted)", marginBottom: 16 }}>
            Sign-ins, account changes, data uploads and prediction runs, newest first.
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" onClick={exportLog} disabled={shown.length === 0}>
            <Download size={14} /> Export CSV
          </button>
          <button type="button" onClick={reload} disabled={loading}>
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
      </div>

      {error && <InlineAlert type="error" style={{ marginBottom: 12 }}>{error}</InlineAlert>}

      {loading && entries.length === 0 ? (
        <SkeletonTable rows={8} />
      ) : (
        <DataTable
          rows={shown}
          rowKey="id"
          searchKeys={["actor", "action", "details"]}
          searchPlaceholder="Search name, action or details…"
          defaultSort={{ key: "occurred_at", dir: "desc" }}
          emptyText="No activity recorded yet. Entries appear as people sign in, upload data and manage accounts."
          toolbar={
            <select value={action} onChange={(e) => setAction(e.target.value)} style={{ width: "auto", minWidth: 190 }} aria-label="Filter by action">
              <option value="ALL">All actions</option>
              {actions.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          }
          columns={[
            { key: "occurred_at", label: "When", render: (e) => formatWhen(e.occurred_at), style: () => ({ whiteSpace: "nowrap" }) },
            { key: "actor", label: "Who", bold: true },
            { key: "role", label: "Role", render: (e) => ROLE_LABEL[e.role] || e.role || "—" },
            {
              key: "action",
              label: "Action",
              render: (e) => <span className={`badge ${ACTION_TONE[e.action] || "badge-gray"}`}>{e.action}</span>,
            },
            { key: "details", label: "Details", sortable: false, render: (e) => e.details || "—" },
          ]}
        />
      )}
    </div>
  );
}
