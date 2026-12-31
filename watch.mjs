import { syncIssues } from "./lib/alerts.mjs";
import { health, primaryLate } from "./public/state.mjs";
const res = await fetch(process.env.AWAKEN_URL + "/api/status", {
  redirect: "error",
  signal: AbortSignal.timeout(15000),
});
if (!res.ok) throw Error("Dashboard unavailable");
const data = await res.json();
const names = (filter) => data.projects.filter(filter).map((p) => p.name);
const down = names(
  (p) =>
    health(p.rows) === "Down" ||
    (p.rows.length > 1 && p.rows.slice(-2).every((r) => r.status !== "OK")),
);
const failed = names((p) => p.rows.at(-1)?.status !== "OK");
syncIssues({ down, failed, late: primaryLate(data) });
