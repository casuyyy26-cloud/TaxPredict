import { useState } from "react";
import { Undo2 } from "lucide-react";
import { API_URL, authHeaders } from "../../context/AppContext";
import { useApiData, invalidateData } from "../../data/api";
import { useFeedback, InlineAlert } from "../../components/ui/Feedback";
import CollapsibleCard from "../../components/ui/CollapsibleCard";
import DataTable from "../../components/ui/DataTable";
import { formatCount } from "../../utils/format";

const when = (iso) =>
  iso ? new Date(iso).toLocaleString("en-PH", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "—";

// The last 50 uploads, with Undo for the most recent one. Undo removes the
// records that upload added and restores the ones it changed.
export default function UploadHistory() {
  const { toast, confirm } = useFeedback();
  const { data, loading, error } = useApiData("/api/uploads");
  const [undoing, setUndoing] = useState(null);
  const uploads = data?.uploads || [];

  async function undo(u) {
    const ok = await confirm({
      title: `Undo upload #${u.id}?`,
      message:
        u.mode === "replace"
          ? `${u.filename || "This upload"} (${when(u.uploaded_at)}) replaced every record. Undoing removes its ${formatCount(u.rows_saved)} records and brings back the ${formatCount(u.rows_updated)} earlier ones. Generate predictions again afterwards so the reports match.`
          : `${u.filename || "This upload"} (${when(u.uploaded_at)}). Records it added will be removed and records it changed will go back to their earlier values. Generate predictions again afterwards so the reports match.`,
      confirmLabel: "Undo upload",
      danger: true,
    });
    if (!ok) return;
    setUndoing(u.id);
    try {
      const res = await fetch(`${API_URL}/api/uploads/${u.id}/undo`, { method: "POST", headers: authHeaders() });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.message || "The upload could not be undone.");
      toast.success(body.message || "Upload undone.");
      invalidateData(); // reloads this list and every page's data
    } catch (err) {
      toast.error(err instanceof TypeError ? "Could not reach the server. Nothing was changed." : err.message);
    } finally {
      setUndoing(null);
    }
  }

  return (
    <div style={{ marginTop: 20 }}>
      <CollapsibleCard
        kind="history"
        title="Upload History"
        subtitle={uploads.length ? `${uploads.length} most recent upload${uploads.length === 1 ? "" : "s"}. Only the latest can be undone.` : "Uploads appear here once records are saved."}
      >
        {error && <InlineAlert type="error" style={{ marginBottom: 12 }}>{error}</InlineAlert>}
        {loading && !data ? (
          <div style={{ color: "var(--tp-muted)", fontSize: 13 }}>Loading…</div>
        ) : (
          <DataTable
            rows={uploads}
            rowKey="id"
            defaultSort={{ key: "uploaded_at", dir: "desc" }}
            emptyText="No uploads recorded yet. Uploads made before this feature was added are not listed."
            columns={[
              { key: "id", label: "#", num: true },
              { key: "uploaded_at", label: "Uploaded", render: (u) => when(u.uploaded_at) },
              { key: "actor", label: "By" },
              {
                key: "filename",
                label: "File",
                render: (u) => (
                  <>
                    {u.filename || "—"}{" "}
                    {u.mode === "replace" && <span className="badge badge-amber">Replaced all</span>}
                  </>
                ),
              },
              { key: "rows_saved", label: "Records", num: true, render: (u) => formatCount(u.rows_saved) },
              { key: "rows_new", label: "New", num: true, render: (u) => formatCount(u.rows_new) },
              {
                key: "rows_updated",
                label: "Changed / Replaced",
                num: true,
                render: (u) => formatCount(u.rows_updated),
              },
              {
                key: "undo",
                label: "",
                sortable: false,
                align: "right",
                render: (u) =>
                  u.undone_at ? (
                    <span className="badge badge-gray" title={`Undone by ${u.undone_by || "unknown"}, ${when(u.undone_at)}`}>
                      Undone
                    </span>
                  ) : u.can_undo ? (
                    <button type="button" className="btn-sm" onClick={() => undo(u)} disabled={undoing !== null} style={{ display: "inline-flex", gap: 5, alignItems: "center" }}>
                      <Undo2 size={13} /> {undoing === u.id ? "Undoing…" : "Undo"}
                    </button>
                  ) : null,
              },
            ]}
          />
        )}
      </CollapsibleCard>
    </div>
  );
}
