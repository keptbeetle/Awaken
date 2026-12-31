import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export function monthWindow(now) {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 1));
  return { start, end, label: start.toISOString().slice(0, 7) };
}

export function summary({ label, start, end }, runs, enabledSince) {
  const scheduled = runs.filter((r) => r.event === "schedule");
  const successful = scheduled.filter((r) => r.conclusion === "success").length;
  const manual = runs.filter((r) => r.event === "workflow_dispatch");
  let expected = 0;
  // Match awaken.yml. GitHub can queue a run after its intended slot.
  for (let t = +start + 127 * 60000; t < +end; t += 6 * 3600000) {
    if (t >= +enabledSince) expected++;
  }
  return [
    "# Awaken checks for " + label + " UTC",
    "",
    "| Workflow results | Count |",
    "| --- | ---: |",
    "| Scheduled slots since setup | " + expected + " |",
    "| Scheduled runs observed | " + scheduled.length + " |",
    "| Successful scheduled runs | " + successful + " |",
    "| Other scheduled outcomes | " + (scheduled.length - successful) + " |",
    "| Estimated missing runs | " +
      Math.max(0, expected - scheduled.length) +
      " |",
    "| Manual checks | " + manual.length + " |",
    "",
    "Counts cover the entire workflow. Delays, disabled schedules, deleted runs or schedule edits can affect the estimate.",
    "A failed check can reflect a network or runner problem. These figures do not measure database uptime.",
    "",
  ].join("\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const repo = process.env.GITHUB_REPOSITORY || "keptbeetle/Awaken";
  const endpoint = "repos/" + repo;
  const api = (...args) =>
    execFileSync("gh", ["api", ...args], { encoding: "utf8" });
  const window = monthWindow(new Date());
  const path = "reports/" + window.label + ".md";
  const publish = process.argv.includes("--publish");
  if (
    publish &&
    (process.env.GITHUB_EVENT_NAME !== "schedule" ||
      process.env.GITHUB_REF !== "refs/heads/main")
  )
    throw Error("Publishing requires a main schedule");
  const workflow = endpoint + "/actions/workflows/awaken.yml";
  const since = new Date(JSON.parse(api(workflow)).created_at);
  const timestamp = (ms) => new Date(ms).toISOString().slice(0, 19) + "Z";
  const range = timestamp(window.start) + ".." + timestamp(+window.end - 1);
  const rows = api(
    workflow + "/runs",
    "--method",
    "GET",
    "-f",
    "created=" + range,
    "-f",
    "per_page=100",
    "--paginate",
    "--jq",
    ".workflow_runs[] | {event,conclusion}",
  );
  const runs = rows
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  const report = summary(window, runs, since);
  console.log(report);
  if (publish && since < window.end) {
    const paths = JSON.parse(
      api(endpoint + "/git/trees/main?recursive=1", "--jq", "[.tree[].path]"),
    );
    if (!paths.includes(path)) {
      api(
        endpoint + "/contents/" + path,
        "--method",
        "PUT",
        "-f",
        "branch=main",
        "-f",
        "message=Archive Awaken checks for " + window.label,
        "-f",
        "content=" + Buffer.from(report).toString("base64"),
      );
    }
  }
}
