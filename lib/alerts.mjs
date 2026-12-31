import { execFileSync } from "node:child_process";

export function changes(open, down, failed, late) {
  const next = new Set([...down, ...(late ? ["@scheduler"] : [])]);
  const actions = [];
  for (const key of next) if (!open.has(key)) actions.push({ key, open: true });
  for (const [key, number] of open)
    if (!next.has(key) && !failed.includes(key))
      actions.push({ key, number, open: false });
  return actions;
}
export function syncIssues({ down, failed, late }, env = process.env, client) {
  const base = "repos/" + env.GITHUB_REPOSITORY + "/issues";
  function api(method, path, body) {
    if (client) return client(method, path, body);
    const value = execFileSync(
      "gh",
      ["api", path, "-X", method, ...(body ? ["--input", "-"] : [])],
      { encoding: "utf8", input: body ? JSON.stringify(body) : undefined },
    );
    return value ? JSON.parse(value) : null;
  }
  const open = new Map();
  for (let page = 1; page <= 10; page++) {
    const issues = api(
      "GET",
      base +
        "?state=open&creator=github-actions%5Bbot%5D&per_page=100&page=" +
        page,
    );
    for (const issue of issues) {
      const key = issue.body?.match(/^<!-- awaken:([a-z0-9_@-]+) -->/i)?.[1];
      if (
        key &&
        !issue.pull_request &&
        issue.user.login === "github-actions[bot]"
      )
        open.set(key, issue.number);
    }
    if (issues.length < 100) break;
  }
  const link =
    "https://github.com/" +
    env.GITHUB_REPOSITORY +
    "/actions/runs/" +
    env.GITHUB_RUN_ID;
  for (const change of changes(open, down, failed, late)) {
    const { key, number } = change;
    if (change.open) {
      const text =
        key === "@scheduler"
          ? "No scheduled report for 12 hours"
          : key + " failed consecutive database checks";
      api("POST", base, {
        title: "[Awaken] " + text,
        body:
          "<!-- awaken:" +
          key +
          " -->\n" +
          text +
          ". Review the [check log](" +
          link +
          ").",
        assignees: [env.GITHUB_REPOSITORY_OWNER],
      });
    } else {
      api("POST", base + "/" + number + "/comments", {
        body:
          "The alert condition cleared. [View the latest check](" + link + ").",
      });
      api("PATCH", base + "/" + number, {
        state: "closed",
        state_reason: "completed",
      });
    }
  }
}
