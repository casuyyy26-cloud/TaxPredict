import { useState } from "react";
import { ChevronRight } from "lucide-react";
import Modal from "./Modal";

// A KPI card that opens a detail popup when clicked.
//
//   <StatCard label="Total Business Tax" value="₱238.5M" tone="blue"
//     hint="Combined tax collected for Overall"
//     detailsTitle="Business tax by barangay"
//     details={() => <table>...</table>} />
//
// `details` is a function so the table is only built when the popup opens.
// On hover a colored panel slides up with `description` (or `hint`).
export default function StatCard({
  label,
  value,
  valueTitle,
  hint,
  description,
  tone = "slate",
  detailsTitle,
  detailsSubtitle,
  details,
  modalSize = "lg",
  style,
}) {
  const [open, setOpen] = useState(false);
  const clickable = typeof details === "function";

  const content = (
    <>
      <div className="tp-stat-label">{label}</div>
      <div className="tp-stat-value" title={valueTitle}>
        {value}
      </div>
      {hint && <div className="tp-stat-sub">{hint}</div>}
      {clickable && (
        <div className="tp-stat-cta">
          View details <ChevronRight size={13} />
        </div>
      )}
      {(description || hint) && (
        <div className="tp-stat-cover" aria-hidden="true">
          <div className="tp-stat-cover-title">{label}</div>
          <div className="tp-stat-cover-text">{description || hint}</div>
          {clickable && (
            <div className="tp-stat-cover-cta">
              Click to view details <ChevronRight size={14} />
            </div>
          )}
        </div>
      )}
    </>
  );

  if (!clickable) {
    return (
      <div className={`tp-stat-card ${tone}`} style={{ cursor: "default", ...style }}>
        {content}
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        className={`tp-stat-card ${tone}`}
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        style={style}
      >
        {content}
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={detailsTitle || label}
        subtitle={detailsSubtitle}
        size={modalSize}
      >
        {open && details()}
      </Modal>
    </>
  );
}
