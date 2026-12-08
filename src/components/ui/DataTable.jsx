import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Search } from "lucide-react";

// A table whose column headers sort it, with an optional search box.
//
//   <DataTable
//     rows={rows} rowKey="barangay"
//     columns={[
//       { key: "barangay", label: "Barangay", bold: true },
//       { key: "gap", label: "Tax Gap", num: true, render: (r) => formatPeso(r.gap) },
//     ]}
//     defaultSort={{ key: "gap", dir: "desc" }}
//     searchKeys={["barangay"]}
//   />
//
// A column sorts by `sortValue(row)` if given, otherwise by row[key].
// Set `sortable: false` to turn sorting off for a column.
// Long lists show `pageSize` rows at first, with a "Show more" button.
export default function DataTable({
  rows,
  columns,
  rowKey,
  defaultSort,
  searchKeys,
  searchPlaceholder = "Search…",
  onRowClick,
  rowTitle,
  emptyText = "No records to show.",
  footer,
  toolbar,
  pageSize = 50,
}) {
  const [sort, setSort] = useState(defaultSort || null);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(pageSize);
  const search = (value) => {
    setQuery(value);
    setLimit(pageSize);
  };

  const shown = useMemo(() => {
    let list = rows || [];
    const q = query.trim().toLowerCase();
    if (q && searchKeys?.length) {
      list = list.filter((r) => searchKeys.some((k) => String(r[k] ?? "").toLowerCase().includes(q)));
    }
    if (sort) {
      const col = columns.find((c) => c.key === sort.key);
      const value = col?.sortValue || ((r) => r[sort.key]);
      const dir = sort.dir === "asc" ? 1 : -1;
      list = [...list].sort((a, b) => {
        const va = value(a);
        const vb = value(b);
        const aEmpty = va === null || va === undefined || va === "";
        const bEmpty = vb === null || vb === undefined || vb === "";
        if (aEmpty || bEmpty) return aEmpty === bEmpty ? 0 : aEmpty ? 1 : -1; // blanks last
        if (typeof va === "number" && typeof vb === "number") return (va - vb) * dir;
        return String(va).localeCompare(String(vb), undefined, { numeric: true }) * dir;
      });
    }
    return list;
  }, [rows, columns, sort, query, searchKeys]);

  const toggleSort = (col) => {
    if (col.sortable === false) return;
    setSort((prev) =>
      prev?.key === col.key
        ? { key: col.key, dir: prev.dir === "asc" ? "desc" : "asc" }
        : { key: col.key, dir: col.num ? "desc" : "asc" }
    );
  };

  const keyOf = (r, i) => (typeof rowKey === "function" ? rowKey(r) : r[rowKey]) ?? i;

  return (
    <div className="tp-table-wrap">
      {(searchKeys?.length || toolbar) && (
        <div className="tp-table-toolbar">
          {searchKeys?.length > 0 && (
            <label className="tp-search">
              <Search size={14} aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => search(e.target.value)}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
              />
            </label>
          )}
          {query && (
            <span className="tp-table-count">
              {shown.length} of {rows.length}
            </span>
          )}
          {toolbar}
        </div>
      )}
      <div style={{ overflowX: "auto" }}>
        <table>
          <thead>
            <tr>
              {columns.map((col) => {
                const active = sort?.key === col.key;
                const canSort = col.sortable !== false;
                const Icon = active ? (sort.dir === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
                return (
                  <th
                    key={col.key}
                    className={col.num ? "tp-num" : undefined}
                    style={col.align ? { textAlign: col.align } : undefined}
                    aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
                  >
                    {canSort ? (
                      <button
                        type="button"
                        className={`tp-th-sort ${active ? "active" : ""}`}
                        onClick={() => toggleSort(col)}
                        title={`Sort by ${col.label}`}
                      >
                        {col.label}
                        <Icon size={12} aria-hidden="true" />
                      </button>
                    ) : (
                      col.label
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="tp-table-empty">
                  {query ? `Nothing matches “${query}”.` : emptyText}
                </td>
              </tr>
            ) : (
              shown.slice(0, limit).map((r, i) => (
                <tr
                  key={keyOf(r, i)}
                  className={onRowClick ? "tp-row-link" : undefined}
                  onClick={onRowClick ? () => onRowClick(r) : undefined}
                  title={onRowClick && rowTitle ? rowTitle(r) : undefined}
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={col.num ? "tp-num" : undefined}
                      style={{
                        ...(col.align ? { textAlign: col.align } : null),
                        ...(col.bold ? { fontWeight: 600 } : null),
                        ...(col.style ? col.style(r) : null),
                      }}
                    >
                      {col.render ? col.render(r) : r[col.key] ?? "—"}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
          {footer}
        </table>
      </div>
      {shown.length > limit && (
        <div className="tp-table-more">
          <span>
            Showing {limit} of {shown.length}
          </span>
          <button type="button" className="btn-sm" onClick={() => setLimit((l) => l + pageSize)}>
            Show {Math.min(pageSize, shown.length - limit)} more
          </button>
          <button type="button" className="btn-sm" onClick={() => setLimit(shown.length)}>
            Show all
          </button>
        </div>
      )}
    </div>
  );
}
