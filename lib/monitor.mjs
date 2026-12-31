import { randomUUID, timingSafeEqual } from "node:crypto";
import { validate, run, publishable } from "../awaken.mjs";
import { day, primaryLate } from "../public/state.mjs";

export class Fault extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}
function requireThat(ok, code = 400, message = "Invalid request") {
  if (!ok) throw new Fault(code, message);
}
function matches(header, token) {
  if (!token || token.length < 32 || !header) return false;
  const a = Buffer.from(header),
    b = Buffer.from("Bearer " + token);
  return a.length === b.length && timingSafeEqual(a, b);
}
const statusPattern =
  /^(OK|HTTP [1-5]\d\d|Missing or invalid public key|Cached or non-JSON response|Database not ready|Invalid JSON|Timeout or network error)$/;
function safeRows(input, projects) {
  requireThat(Array.isArray(input) && input.length === projects.length);
  return projects.map(({ name }) => {
    const r = input.find((v) => v?.name === name);
    requireThat(
      r &&
        typeof r.status === "string" &&
        statusPattern.test(r.status) &&
        Number.isSafeInteger(r.ms) &&
        r.ms >= 0 &&
        r.ms <= 600000 &&
        Number.isInteger(r.attempt) &&
        r.attempt >= 1 &&
        r.attempt <= 3,
    );
    return { name, status: r.status, attempt: r.attempt, ms: r.ms };
  });
}
export function snapshot(s, base) {
  return {
    revision: s.revision || 0,
    started: s.started,
    lastScheduled: s.lastScheduled,
    lastBackup: s.lastBackup,
    heartbeat: !!s.ping,
    projects: [...base, ...s.managed].map((p) => ({
      name: p.name,
      type: p.ref ? "Supabase RPC" : "Health API",
      managed: s.managed.some((m) => m.name === p.name),
      rows: s.rows.filter((r) => r.name === p.name),
    })),
  };
}

export function monitor({
  base,
  store,
  env,
  check = run,
  clock = Date.now,
  send = fetch,
}) {
  validate(base);
  return async ({ kind, auth, body = {} }) => {
    const backup = kind === "backup",
      writer = kind === "record",
      admin = kind === "manage";
    requireThat(["status", "backup", "record", "manage"].includes(kind), 404);
    if (kind !== "status")
      requireThat(
        matches(
          auth,
          backup
            ? env.CRON_SECRET
            : writer
              ? env.AWAKEN_WRITER
              : env.AWAKEN_OWNER,
        ),
        401,
        "Invalid access key",
      );
    const { state, tag } = await store.read();
    const s = state ?? { started: clock(), rows: [], managed: [], ids: [] };
    s.rows = s.rows.filter((r) => clock() - r.at < 32 * day);
    if (kind === "status") return snapshot(s, base);
    requireThat(body && typeof body === "object");
    const all = [...base, ...s.managed];
    const save = async () => {
      s.revision = (s.revision || 0) + 1;
      await store.write(s, tag);
    };
    if (admin) {
      if (body.action === "login") return snapshot(s, base);
      if (body.action === "heartbeat") {
        requireThat(
          typeof body.url === "string" &&
            (!body.url ||
              /^https:\/\/hc-ping\.com\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(
                body.url,
              )),
          400,
          "Use a private https://hc-ping.com/UUID ping URL.",
        );
        s.ping = body.url;
        await save();
        return snapshot(s, base);
      }
      if (body.action === "remove") {
        requireThat(
          s.managed.some((p) => p.name === body.name),
          400,
          "Only projects added here can be removed.",
        );
        s.managed = s.managed.filter((p) => p.name !== body.name);
        s.rows = s.rows.filter((r) => r.name !== body.name);
        await save();
        return snapshot(s, base);
      }
      if (body.action === "add") {
        const p = { name: body.name, ref: body.ref };
        try {
          validate([
            ...all.map(({ name, ref, url, expect }) =>
              ref ? { name, ref } : { name, url, expect },
            ),
            p,
          ]);
        } catch {
          throw new Fault(
            400,
            "Use a unique project name and a 20-character project reference.",
          );
        }
        requireThat(
          !all.some((other) => other.ref === p.ref) && all.length < 8,
          400,
          "Duplicate project or eight-project dashboard limit reached.",
        );
        requireThat(
          publishable(body.key, p.ref),
          400,
          "Use a publishable or matching anon key.",
        );
        const [row] = await check([p], { keys: { [p.name]: body.key } });
        requireThat(
          row.status === "OK",
          422,
          "Probe failed. Check the public key and awaken_ping() function. " +
            row.status,
        );
        s.managed.push({ ...p, key: body.key });
        s.rows.push({ ...row, at: clock(), source: "Manual" });
        await save();
        return snapshot(s, base);
      }
      requireThat(body.action === "check");
      requireThat(
        !s.lastManual || clock() - s.lastManual >= 30000,
        429,
        "Please wait 30 seconds before running another check.",
      );
    }
    let source = backup ? "Backup" : "Manual";
    let id;
    if (writer) {
      requireThat(
        typeof body.id === "string" &&
          /^\d{1,20}-\d{1,6}$/.test(body.id) &&
          typeof body.scheduled === "boolean",
      );
      id = "gh-" + body.id;
      source = body.scheduled ? "Scheduled" : "GitHub";
    } else id = backup ? "backup-" + Math.floor(clock() / day) : randomUUID();
    if (!s.ids.includes(id)) {
      const extra = s.managed.map(({ name, ref }) => ({ name, ref }));
      const keys = {
        ...JSON.parse(env.AWAKEN_KEYS || "{}"),
        ...Object.fromEntries(s.managed.map((p) => [p.name, p.key])),
      };
      const incoming = writer ? safeRows(body.results, base) : [];
      const targets = writer ? extra : [...base, ...extra];
      const rows = [
        ...incoming,
        ...(targets.length ? await check(targets, { keys }) : []),
      ];
      const now = clock();
      s.rows = [
        ...s.rows,
        ...rows.map((r) => ({ ...r, at: now, source })),
      ].slice(-4000);
      s.ids = [...s.ids.slice(-255), id];
      if (source === "Scheduled") s.lastScheduled = now;
      if (backup) s.lastBackup = now;
      if (admin) s.lastManual = now;
      await save();
    }
    const data = snapshot(s, base);
    if (admin) return data;
    const down = data.projects
      .filter(
        (p) =>
          p.rows.length >= 2 &&
          p.rows.slice(-2).every((r) => r.status !== "OK"),
      )
      .map((p) => p.name);
    const failed = data.projects
      .filter((p) => p.rows.at(-1)?.status !== "OK")
      .map((p) => p.name);
    const late = primaryLate(data, clock());
    if (s.ping && source === "Scheduled") {
      const r = await send(s.ping + (down.length ? "/fail" : ""), {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(6000),
      });
      requireThat(r.ok, 502, "Heartbeat unavailable");
    }
    return { failed, down, late, source };
  };
}
