import { useCallback, useEffect, useMemo, useState } from "react";
import { API_URL, authHeaders } from "../context/AppContext";

// Shared, cached GET requests. Pages that need the same data (e.g. the
// prediction list) share one download instead of each fetching it again.
// Uploading data or generating predictions calls invalidateData(), which
// clears the cache and makes open pages load fresh copies.

const CACHE_MS = 5 * 60 * 1000;
const cache = new Map(); // path -> { at, promise }
const listeners = new Set();

async function fetchJson(path) {
  const res = await fetch(`${API_URL}${path}`, { headers: authHeaders() });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(body.message || `The server returned an error (${res.status}).`);
    err.status = res.status;
    throw err;
  }
  return body;
}

// Large lists come in pages: the hosting limits one response to about
// 4.5 MB. "all:/api/predictions" loads the first page, then the rest at once.
const PAGE_SIZE = 8000;
async function fetchAllPages(path) {
  const sep = path.includes("?") ? "&" : "?";
  const first = await fetchJson(`${path}${sep}page=1&limit=${PAGE_SIZE}`);
  const total = Number(first.total) || 0;
  const pages = Math.ceil(total / PAGE_SIZE);
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, pages - 1) }, (_, i) => fetchJson(`${path}${sep}page=${i + 2}&limit=${PAGE_SIZE}`))
  );
  const rows = [first, ...rest].flatMap((p) => p.rows || []);
  return { rows, total: Math.max(total, rows.length) };
}

export async function getJson(path, { force = false } = {}) {
  const hit = cache.get(path);
  if (!force && hit && Date.now() - hit.at < CACHE_MS) return hit.promise;

  const promise = path.startsWith("all:") ? fetchAllPages(path.slice(4)) : fetchJson(path);
  cache.set(path, { at: Date.now(), promise });
  // Failed requests are not kept, so the next visit tries again.
  promise.catch(() => {
    if (cache.get(path)?.promise === promise) cache.delete(path);
  });
  return promise;
}

export function invalidateData() {
  cache.clear();
  listeners.forEach((fn) => fn());
}

export function friendlyError(err) {
  if (!err) return "";
  if (err instanceof TypeError) return "Could not reach the server. Check your connection and try again.";
  return err.message || "Something went wrong while loading data.";
}

// { data, loading, error, reload } for one API path. Pass null to skip.
export function useApiData(path) {
  const [state, setState] = useState({ data: null, loading: Boolean(path), error: "" });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    listeners.add(bump);
    return () => listeners.delete(bump);
  }, []);

  useEffect(() => {
    if (!path) {
      setState({ data: null, loading: false, error: "" });
      return undefined;
    }
    let live = true;
    setState((s) => ({ ...s, loading: true, error: "" }));
    getJson(path)
      .then((data) => live && setState({ data, loading: false, error: "" }))
      .catch((err) => live && setState({ data: null, loading: false, error: friendlyError(err) }));
    return () => {
      live = false;
    };
  }, [path, version]);

  const reload = useCallback(() => {
    if (path) cache.delete(path);
    setVersion((v) => v + 1);
  }, [path]);

  return { ...state, reload };
}

const rowsOf = (data) =>
  Array.isArray(data) ? data : data?.rows || data?.predictions || data?.data || [];

export function usePredictions() {
  const res = useApiData("all:/api/predictions");
  const rows = useMemo(() => rowsOf(res.data), [res.data]);
  return { ...res, rows };
}

export function useBusinesses(enabled = true) {
  const res = useApiData(enabled ? "all:/api/businesses" : null);
  const rows = useMemo(() => rowsOf(res.data), [res.data]);
  return { ...res, rows, total: res.data?.total ?? 0 };
}

export function yearsOf(rows) {
  return [...new Set(rows.map((r) => Number(r.year)).filter((y) => Number.isFinite(y) && y > 0))].sort(
    (a, b) => b - a
  );
}
