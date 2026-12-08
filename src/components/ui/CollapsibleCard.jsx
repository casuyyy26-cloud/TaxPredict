import { useState } from "react";
import { ChevronDown } from "lucide-react";

// A card whose content opens with a "Show chart" / "Show table" toggle,
// as used on Revenue Analytics and the barangay profiles.
export default function CollapsibleCard({ title, subtitle, kind = "chart", defaultOpen = false, children }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={`tp-collapsible ${open ? "open" : ""}`}>
      <button type="button" className="tp-collapsible-head" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <div>
          <div className="tp-collapsible-title">{title}</div>
          {subtitle && <div className="tp-collapsible-sub">{subtitle}</div>}
        </div>
        <span className="tp-collapsible-toggle">
          {open ? `Hide ${kind}` : `Show ${kind}`}
          <ChevronDown size={18} aria-hidden="true" />
        </span>
      </button>
      {open && <div className="tp-collapsible-body">{children}</div>}
    </div>
  );
}
