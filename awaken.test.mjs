import assert from "node:assert/strict";
import { test } from "node:test";
import { run, validate } from "./awaken.mjs";
import { monthWindow, summary } from "./report.mjs";

const app = {
  name: "App",
  url: "https://app.example/health",
  expect: ["ok", "databaseReady"],
};
const db = { name: "Db", ref: "abcdefghijabcdefghij" };
const healthy = () => Response.json({ ok: true, databaseReady: true });
const sleep = async () => {};

test("checks the database fields with a fresh GET and sends no credentials", async () => {
  const [result] = await run([app], {
    keys: { App: "secret" },
    request(url, options) {
      assert.equal(url, app.url);
      assert.equal(options.method, "GET");
      assert.equal(options.redirect, "manual");
      assert.equal(options.cache, "no-store");
      assert.equal(options.headers.apikey, undefined);
      return healthy();
    },
  });
  assert.equal(result.status, "OK");
});

test("a database error fails even on HTTP 200 and does not block other projects", async () => {
  const results = await run(
    [app, { ...app, name: "Other", url: "https://other.example" }],
    {
      sleep,
      request: (url) =>
        url === app.url
          ? Response.json({ ok: true, databaseReady: false })
          : healthy(),
    },
  );
  assert.equal(
    results.find((r) => r.name === "App").status,
    "Database not ready",
  );
  assert.equal(results.find((r) => r.name === "Other").status, "OK");
});

test("retries transient errors and recovers on the third attempt", async () => {
  const delays = [];
  let count = 0;
  const [r] = await run([app], {
    sleep: (ms) => delays.push(ms),
    request() {
      count++;
      if (count === 1) throw new Error("network error");
      if (count === 2) return new Response("", { status: 503 });
      return healthy();
    },
  });
  assert.deepEqual(delays, [3000, 10000]);
  assert.equal(r.status, "OK");
  assert.equal(r.attempt, 3);
});

test("timeouts stop after three tries and never log response details", async () => {
  const [r] = await run([app], {
    sleep,
    request() {
      throw Error("private message");
    },
  });
  assert.equal(r.attempt, 3);
  assert.equal(r.status, "Timeout or network error");
  assert.doesNotMatch(JSON.stringify(r), /private/);
});

test("no retries on denied, redirected, cached, invalid JSON or HTML responses", async () => {
  for (const response of [
    new Response("", { status: 403 }),
    Response.redirect("https://other.example"),
    Response.json({ ok: true, databaseReady: true }, { headers: { Age: "2" } }),
    new Response("{", { headers: { "content-type": "application/json" } }),
    new Response("<html>"),
  ]) {
    const [r] = await run([app], { sleep, request: () => response });
    assert.notEqual(r.status, "OK");
    assert.equal(r.attempt, 1);
  }
});

test("Supabase mode uses only the fixed RPC host and accepts a literal true", async () => {
  const keys = { Db: "sb_publishable_fake" };
  const [r] = await run([db], {
    keys,
    request(url, options) {
      assert.equal(
        url,
        "https://" + db.ref + ".supabase.co/rest/v1/rpc/awaken_ping",
      );
      assert.equal(options.headers.apikey, keys.Db);
      return Response.json(true);
    },
  });
  assert.equal(r.status, "OK");
  const [bad] = await run([db], {
    keys,
    sleep,
    request: () => Response.json({ ok: true }),
  });
  assert.notEqual(bad.status, "OK");
});

test("rejects privileged, missing and cross-project keys before sending", async () => {
  const jwt = (role, ref) =>
    "a." +
    Buffer.from(JSON.stringify({ role, ref })).toString("base64url") +
    ".b";
  let calls = 0;
  const request = () => {
    calls++;
    return Response.json(true);
  };
  for (const Db of [
    undefined,
    "sb_secret_no",
    jwt("service_role", db.ref),
    jwt("anon", "other"),
  ]) {
    const [r] = await run([db], { keys: { Db }, request, sleep });
    assert.notEqual(r.status, "OK");
  }
  assert.equal(calls, 0);
  const [r] = await run([db], { keys: { Db: jwt("anon", db.ref) }, request });
  assert.equal(r.status, "OK");
});

test("rejects malformed project configurations", () => {
  for (const projects of [
    [],
    [app, app],
    [{ ...app, expect: [] }],
    [{ ...app, url: "http://example.org" }],
    [{ ...app, url: "https://user:pass@example.org" }],
    [{ ...app, url: app.url + "?token=x" }],
    [{ ...db, url: app.url }],
    [{ ...db, ref: "bad/path" }],
  ]) {
    assert.throws(() => validate(projects));
  }
});

test("previous month rolls across years and manual runs do not fill missed slots", () => {
  const window = monthWindow(new Date("2027-01-01T01:00:00Z"));
  assert.equal(window.label, "2026-12");
  const report = summary(
    window,
    [
      { event: "schedule", conclusion: "success" },
      { event: "schedule", conclusion: "failure" },
      { event: "workflow_dispatch", conclusion: "success" },
    ],
    new Date("2026-12-31T03:00:00Z"),
  );
  assert.match(report, /Scheduled slots since setup \| 3 /);
  assert.match(report, /Estimated missing runs \| 1 /);
  assert.match(report, /Other scheduled outcomes \| 1 /);
});
