import base from "./projects.json" with { type: "json" };
import { run } from "./awaken.mjs";
import { syncIssues } from "./lib/alerts.mjs";
import { setTimeout as sleep } from "node:timers/promises";
const env = process.env;
const results = await run(base, { keys: JSON.parse(env.AWAKEN_KEYS || "{}") });
console.table(results);
if (results.some((r) => r.status !== "OK")) process.exitCode = 1;
if (!env.AWAKEN_WRITER || env.GITHUB_REF !== "refs/heads/main") {
  console.log("Dashboard sync disabled for this run.");
  if (
    env.GITHUB_REPOSITORY === "keptbeetle/Awaken" &&
    env.GITHUB_REF === "refs/heads/main"
  )
    process.exitCode = 1;
} else {
  const url = env.AWAKEN_URL;
  if (!/^https:\/\/[a-z0-9-]+\.vercel\.app$/.test(url))
    throw Error("Invalid dashboard origin");
  const body = JSON.stringify({
    id: env.GITHUB_RUN_ID + "-" + env.GITHUB_RUN_ATTEMPT,
    scheduled: env.GITHUB_EVENT_NAME === "schedule",
    results,
  });
  let report;
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(url + "/api/record", {
        method: "POST",
        headers: {
          authorization: "Bearer " + env.AWAKEN_WRITER,
          "content-type": "application/json",
        },
        redirect: "error",
        body,
        signal: AbortSignal.timeout(175000),
      });
      if (res.ok) {
        report = await res.json();
        break;
      }
      console.error("Report rejected", res.status);
      if (res.status === 401 || res.status === 400) break;
    } catch {
      console.error("Report unavailable");
    }
    await sleep(3000);
  }
  if (!report) throw Error("Could not record checks on the dashboard");
  syncIssues(report);
  if (report.failed.length) {
    console.error("Unhealthy projects:", report.failed.join(", "));
    process.exitCode = 1;
  }
  console.log("Dashboard updated");
}
