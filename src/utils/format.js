// One money format for the whole app.
// Compact amounts always carry their unit (K / M / B), so "₱26.4" is never
// ambiguous; exact amounts are available for tooltips and detail views.

const PESO = "₱";

function toNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

// ₱1,234,567 (no decimals) or ₱1,234,567.89 with decimals = 2
export function formatPeso(value, decimals = 0) {
  const n = toNumber(value);
  return `${n < 0 ? "-" : ""}${PESO}${Math.abs(n).toLocaleString("en-PH", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

// ₱26.4M, ₱512.3K, ₱1.2B, ₱950
export function formatPesoCompact(value, decimals = 1) {
  const n = toNumber(value);
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1e9) return `${sign}${PESO}${(abs / 1e9).toFixed(decimals)}B`;
  if (abs >= 1e6) return `${sign}${PESO}${(abs / 1e6).toFixed(decimals)}M`;
  if (abs >= 1e3) return `${sign}${PESO}${(abs / 1e3).toFixed(decimals)}K`;
  return `${sign}${PESO}${abs.toLocaleString("en-PH", { maximumFractionDigits: 0 })}`;
}

// Some API endpoints (e.g. /api/districts) return amounts already divided
// by one million. These helpers take that value and format it correctly.
export function formatPesoFromMillions(millions, decimals = 1) {
  return formatPesoCompact(toNumber(millions) * 1e6, decimals);
}

export function formatPesoExactFromMillions(millions) {
  return formatPeso(Math.round(toNumber(millions) * 1e6));
}

export function formatPercent(value, decimals = 1) {
  return `${toNumber(value).toFixed(decimals)}%`;
}

export function formatCount(value) {
  return toNumber(value).toLocaleString("en-PH");
}
