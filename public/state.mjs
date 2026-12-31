export const hour = 3600000,
  day = hour * 24;
export function health(rows, now = Date.now()) {
  const last = rows.at(-1);
  if (!last) return "Pending";
  if (now - last.at >= 12 * hour) return "Stale";
  if (last.status === "OK") return "Healthy";
  return rows.at(-2)?.status === "OK" || rows.length === 1
    ? "Degraded"
    : "Down";
}
export function metrics(rows) {
  const good = rows.filter((r) => r.status === "OK");
  return {
    success: rows.length ? (100 * good.length) / rows.length : null,
    latency: good.length
      ? Math.round(good.reduce((total, r) => total + r.ms, 0) / good.length)
      : null,
    failed: rows.length - good.length,
  };
}
export function incidents(rows) {
  const events = [];
  for (const r of rows) {
    const current = events.at(-1);
    if (r.status === "OK") {
      if (current && !current.end) current.end = r.at;
    } else if (current && !current.end) {
      current.count++;
      current.reason = r.status;
    } else events.push({ start: r.at, reason: r.status, count: 1 });
  }
  return events;
}
export function nextSlot(now = Date.now()) {
  const interval = 6 * hour,
    offset = 127 * 60000;
  return (Math.floor((now - offset) / interval) + 1) * interval + offset;
}
export function primaryLate(data, now = Date.now()) {
  return now - (data.lastScheduled || data.started) >= 12 * hour;
}
