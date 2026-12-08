import { useCallback } from "react";
import { useLocation, useNavigate } from "react-router-dom";

export function barangayPath(name) {
  return `/barangay/${encodeURIComponent(String(name || "").trim())}`;
}

// Opens a barangay's profile page, keeping the selected year/quarter.
export function useOpenBarangay() {
  const navigate = useNavigate();
  const location = useLocation();
  return useCallback(
    (name) => navigate({ pathname: barangayPath(name), search: location.search }),
    [navigate, location.search]
  );
}
