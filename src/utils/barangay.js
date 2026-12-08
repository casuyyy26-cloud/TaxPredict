// Barangay names arrive in different forms ("BANAY-BANAY", "Banaybanay",
// "Barangay Uno"). normalizeBarangay gives one comparable key.
export function normalizeBarangay(value) {
  if (!value) return "";
  return String(value)
    .toLowerCase()
    .trim()
    .replace(/^barangay\s+/i, "")
    .replace(/^brgy\.\s*/i, "")
    .replace(/^brgy\s+/i, "")
    .replace(/[-_]+/g, "")
    .replace(/\s+/g, " ");
}

// "BANAY-BANAY" -> "Banay-Banay", "BARANGAY UNO" -> "Barangay Uno"
export function displayBarangay(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/(^|[\s-(])([a-z])/g, (m, sep, ch) => sep + ch.toUpperCase());
}
