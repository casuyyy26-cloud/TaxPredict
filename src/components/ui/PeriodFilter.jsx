import { QUARTERS } from "../../hooks/usePeriod";

// The same Year + Quarter control on every page.
export default function PeriodFilter({
  years = [],
  year,
  quarter,
  onYear,
  onQuarter,
  allowAllYears = true,
  disabled = false,
  children,
  style,
}) {
  return (
    <div className="tp-period" style={style}>
      <label className="tp-period-field">
        <span>Year</span>
        <select value={year} onChange={(e) => onYear(e.target.value)} disabled={disabled || years.length === 0}>
          {allowAllYears && <option value="ALL">All years</option>}
          {years.map((y) => (
            <option key={y} value={String(y)}>
              {y}
            </option>
          ))}
        </select>
      </label>
      <div className="tp-period-field" role="group" aria-label="Quarter">
        <span>Quarter</span>
        <div className="tp-seg">
          {["ALL", ...QUARTERS].map((q) => (
            <button
              key={q}
              type="button"
              aria-pressed={quarter === q}
              className={quarter === q ? "active" : ""}
              onClick={() => onQuarter(q)}
              disabled={disabled}
            >
              {q === "ALL" ? "All" : q}
            </button>
          ))}
        </div>
      </div>
      {children && <div className="tp-period-extra">{children}</div>}
    </div>
  );
}
