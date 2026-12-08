import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";

export const QUARTERS = ["Q1", "Q2", "Q3", "Q4"];

// The selected year and quarter live in the page address (?year=2024&quarter=Q2),
// so they carry over between pages and a copied link opens the same view.
export function usePeriod() {
  const [params, setParams] = useSearchParams();
  const rawYear = params.get("year");
  const rawQuarter = (params.get("quarter") || "").toUpperCase();
  const year = rawYear && /^\d{4}$/.test(rawYear) ? rawYear : "ALL";
  const quarter = QUARTERS.includes(rawQuarter) ? rawQuarter : "ALL";

  const update = useCallback(
    (changes) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          Object.entries(changes).forEach(([key, value]) => {
            if (!value || value === "ALL") next.delete(key);
            else next.set(key, String(value));
          });
          return next;
        },
        { replace: true }
      ),
    [setParams]
  );

  const setYear = useCallback((y) => update({ year: y }), [update]);
  const setQuarter = useCallback((q) => update({ quarter: q }), [update]);

  return { year, quarter, setYear, setQuarter, setPeriod: update };
}

export function matchesPeriod(row, year, quarter) {
  return (
    (year === "ALL" || String(row.year) === String(year)) &&
    (quarter === "ALL" || String(row.quarter).toUpperCase() === quarter)
  );
}

export function periodLabel(year, quarter) {
  if (year === "ALL" && quarter === "ALL") return "all years";
  if (year === "ALL") return `${quarter} of all years`;
  if (quarter === "ALL") return String(year);
  return `${quarter} ${year}`;
}
