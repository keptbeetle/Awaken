import { test } from "node:test";
import assert from "node:assert/strict";
import { monitor, Fault } from "./lib/monitor.mjs";
import { changes, syncIssues } from "./lib/alerts.mjs";
import {
  health,
  incidents,
  metrics,
  primaryLate,
  hour,
  nextSlot,
  day,
} from "./public/state.mjs";
test("GitHub issue lifecycle assigns once, ignores unrelated issues and resolves after recovery", () => {
  const env = {
    GITHUB_REPOSITORY: "demo/sample",
    GITHUB_REPOSITORY_OWNER: "demo",
    GITHUB_RUN_ID: "321",
  };
  const actions = [];
  const issues = [
    { body: "<!-- awaken:other -->", user: { login: "stranger" }, number: 15 },
  ];
  const client = (method, path, body) => {
    if (method === "GET") return issues;
    actions.push({ method, path, body });
    if (path.endsWith("/issues"))
      issues.push({
        ...body,
        user: { login: "github-actions[bot]" },
        number: 23,
      });
  };
  const alert = { down: ["A"], failed: ["A"], late: false };
  syncIssues(alert, env, client);
  syncIssues(alert, env, client);
  assert.equal(actions.length, 1);
  assert.deepEqual(actions[0].body.assignees, ["demo"]);
  syncIssues({ down: [], failed: [], late: false }, env, client);
  assert.equal(actions[1].path, "repos/demo/sample/issues/23/comments");
  assert.equal(actions[2].body.state, "closed");
  assert.deepEqual(changes(new Map(), [], [], true), [
    { key: "@scheduler", open: true },
  ]);
});
const base = [{ name: "A", url: "https://app.example/health", expect: ["ok"] }];
const env = {
  AWAKEN_OWNER: "1".repeat(64),
  AWAKEN_WRITER: "2".repeat(64),
  CRON_SECRET: "3".repeat(64),
};
const auth = "Bearer " + env.AWAKEN_OWNER;
const success = { name: "A", status: "OK", ms: 53, attempt: 1 };
const failure = { ...success, status: "HTTP 503", attempt: 3 };
const extra = {
  name: "B",
  ref: "abcdefghijklmnopqrst",
  key: "sb_publishable_test",
};
function fixture() {
  let state,
    tag = 0,
    now = 1800000000000,
    probes = 0,
    unavailable = false,
    fail = false;
  const sent = [];
  const store = {
    async read() {
      if (unavailable) throw Error("outage");
      return { state: structuredClone(state), tag };
    },
    async write(s, t) {
      if (t !== tag) throw new Fault(409, "conflict");
      state = structuredClone(s);
      tag++;
    },
  };
  const send = async (url) => {
    sent.push(url);
    return { ok: true };
  };
  const check = async (targets) => {
    probes++;
    return targets.map((p) => ({
      ...(fail ? failure : success),
      name: p.name,
    }));
  };
  const api = monitor({ base, env, clock: () => now, store, check, send });
  return {
    sent,
    api,
    read: () => api({ kind: "status" }),
    advance: (ms) => (now += ms),
    probes: () => probes,
    offline: () => (unavailable = true),
    fail: () => (fail = true),
    admin: (action, args = {}) =>
      api({ kind: "manage", auth, body: { action, ...args } }),
    backup: () => api({ kind: "backup", auth: "Bearer " + env.CRON_SECRET }),
    record: (id, row = success, scheduled = true) =>
      api({
        kind: "record",
        auth: "Bearer " + env.AWAKEN_WRITER,
        body: { scheduled, id: id + "-1", results: [row] },
      }),
  };
}
test("missing and wrong role credentials cannot write or probe", async () => {
  const f = fixture();
  for (const kind of ["manage", "record", "backup"]) {
    for (const token of [
      undefined,
      "Bearer ",
      kind === "manage" ? env.CRON_SECRET : auth,
    ]) {
      await assert.rejects(f.api({ kind, auth: token }), { code: 401 });
    }
  }
  assert.equal(f.probes(), 0);
  assert.deepEqual((await f.read()).projects[0].rows, []);
});
test("manual triggers are bounded and leave the scheduled clock untouched", async () => {
  const f = fixture();
  await f.admin("check");
  await assert.rejects(f.admin("check"), { code: 429 });
  f.advance(31000);
  const s = await f.admin("check");
  assert.equal(s.lastScheduled, undefined);
  assert.equal(s.projects[0].rows.length, 2);
});
test("duplicate GitHub delivery and cron replay cannot double count", async () => {
  const f = fixture();
  await f.record(1);
  await f.record(1);
  await f.backup();
  await f.backup();
  assert.equal((await f.read()).projects[0].rows.length, 2);
  assert.equal(f.probes(), 1);
  f.advance(day);
  await f.backup();
  assert.equal(f.probes(), 2);
});
test("a stale schedule remains overdue even with a healthy backup", async () => {
  const f = fixture();
  await f.record(1);
  f.advance(12 * hour);
  await f.backup();
  const s = await f.read();
  assert(primaryLate(s, s.lastBackup));
  assert.equal(health(s.projects[0].rows, s.lastBackup), "Healthy");
  await f.record(2);
  assert(!primaryLate(await f.read(), s.lastBackup));
});
test("untrusted status text, unknown names, and negative durations are rejected", async () => {
  const f = fixture();
  for (const row of [
    { status: "<html>" },
    { ms: -1 },
    { attempt: 4 },
    { name: "B" },
  ])
    await assert.rejects(f.record(1, { ...success, ...row }), { code: 400 });
});
test("two failures trigger one alert, recovery closes only the matching issue", async () => {
  const f = fixture();
  const first = await f.record(1, failure);
  assert.deepEqual(first.down, []);
  const second = await f.record(2, failure);
  assert.deepEqual(second.down, ["A"]);
  const open = new Map([["A", 44]]);
  assert.deepEqual(changes(new Map(), second.down, second.failed, false), [
    { key: "A", open: true },
  ]);
  assert.deepEqual(changes(open, second.down, second.failed, false), []);
  assert.deepEqual(changes(open, [], ["A"], false), []);
  const recovery = await f.record(3);
  assert.deepEqual(changes(open, recovery.down, recovery.failed, false), [
    { key: "A", number: 44, open: false },
  ]);
  const rows = (await f.read()).projects[0].rows;
  assert.equal(incidents(rows)[0].count, 2);
  assert.equal(incidents(rows)[0].end, rows.at(-1).at);
  assert.equal(metrics(rows).latency, 53);
});
test("managed projects need a successful first check, stay private and are removable", async () => {
  const f = fixture();
  await assert.rejects(f.admin("add", { ...extra, key: "sb_secret_bad" }), {
    code: 400,
  });
  await f.admin("add", extra);
  await assert.rejects(f.admin("add", extra), { code: 400 });
  await f.record(1);
  const s = await f.read();
  assert.equal(s.projects[1].rows.length, 2);
  assert(!JSON.stringify(s).includes(extra.key));
  assert(!JSON.stringify(s).includes(extra.ref));
  await assert.rejects(f.admin("remove", { name: "A" }), { code: 400 });
  await f.admin("remove", { name: "B" });
  f.fail();
  await assert.rejects(f.admin("add", extra), { code: 422 });
  assert.equal((await f.read()).projects.length, 1);
});
test("independent heartbeat only runs on scheduled reports and signals failure and recovery", async () => {
  const f = fixture(),
    url = "https://hc-ping.com/00000000-0000-0000-0000-000000000000";
  await assert.rejects(f.admin("heartbeat", { url: "https://example.com" }), {
    code: 400,
  });
  await f.admin("heartbeat", { url });
  await f.backup();
  await f.record(1, success, false);
  assert.equal(f.sent.length, 0);
  await f.record(2, failure);
  await f.record(3, failure);
  await f.record(4);
  assert.deepEqual(f.sent, [url, url + "/fail", url]);
  assert(!JSON.stringify(await f.read()).includes(url));
  await f.admin("heartbeat", { url: "" });
  await f.record(5);
  assert.equal(f.sent.length, 3);
});
test("storage conflict is retryable without losing an earlier report", async () => {
  const f = fixture();
  const results = await Promise.allSettled([f.record(1), f.record(2)]);
  assert.equal(results.filter((r) => r.reason?.code === 409).length, 1);
  await f.record(1);
  await f.record(2);
  assert.equal((await f.read()).projects[0].rows.length, 2);
  f.offline();
  await assert.rejects(f.read(), /outage/);
});
test("cold start, stale cutoff, no successful readings, retention and UTC rollover", async () => {
  const f = fixture();
  assert.equal(health([]), "Pending");
  assert.equal(metrics([]).success, null);
  assert.equal(metrics([failure]).latency, null);
  await f.record(1);
  const s = await f.read();
  assert.equal(
    health(s.projects[0].rows, s.lastScheduled + 12 * hour),
    "Stale",
  );
  f.advance(33 * day);
  await f.record(2);
  assert.equal((await f.read()).projects[0].rows.length, 1);
  assert.equal(
    new Date(nextSlot(Date.parse("2026-12-31T20:07:00Z"))).toISOString(),
    "2027-01-01T02:07:00.000Z",
  );
});
