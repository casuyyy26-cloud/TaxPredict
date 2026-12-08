// Gray placeholder shapes shown while data loads, so the layout doesn't jump.

export function Skeleton({ width = "100%", height = 14, radius = 8, style }) {
  return (
    <span
      className="tp-skeleton"
      aria-hidden="true"
      style={{ width, height, borderRadius: radius, ...style }}
    />
  );
}

// A row of stat-card placeholders.
export function SkeletonCards({ count = 3, height = 120 }) {
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(auto-fit, minmax(200px, 1fr))`,
        gap: 16,
        marginBottom: 20,
      }}
    >
      {Array.from({ length: count }).map((_, i) => (
        <Skeleton key={i} height={height} radius={12} />
      ))}
    </div>
  );
}

// A table placeholder: header bar plus rows.
export function SkeletonTable({ rows = 6 }) {
  return (
    <div
      style={{
        background: "var(--tp-surface)",
        border: "1px solid var(--tp-border)",
        borderRadius: 12,
        padding: 16,
        display: "flex",
        flexDirection: "column",
        gap: 12,
      }}
    >
      <Skeleton height={18} width="40%" />
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} height={14} />
      ))}
    </div>
  );
}

// Full page placeholder: filters, cards, and a table.
export function SkeletonPage({ cards = 3, rows = 6 }) {
  return (
    <div role="status" aria-label="Loading">
      <div style={{ display: "flex", gap: 10, marginBottom: 20 }}>
        <Skeleton width={160} height={34} />
        <Skeleton width={240} height={34} />
      </div>
      <SkeletonCards count={cards} />
      <SkeletonTable rows={rows} />
    </div>
  );
}
