import { readFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";
import { pathToFileURL } from "node:url";

const identifier = /^[a-zA-Z][a-zA-Z0-9_-]{0,62}$/;
const refPattern = /^[a-z0-9]{20}$/;

export function validate(projects) {
  if (!Array.isArray(projects) || !projects.length)
    throw Error("No projects configured");
  const seen = new Set();
  for (const p of projects) {
    if (
      typeof p?.name !== "string" ||
      !identifier.test(p.name) ||
      seen.has(p.name.toLowerCase())
    ) {
      throw Error("Each project needs a unique, short alphanumeric name");
    }
    seen.add(p.name.toLowerCase());
    if (Object.hasOwn(p, "ref")) {
      if (
        typeof p.ref !== "string" ||
        !refPattern.test(p.ref) ||
        Object.keys(p).some((k) => !["name", "ref"].includes(k))
      ) {
        throw Error("Invalid Supabase configuration for " + p.name);
      }
    } else {
      const url = URL.parse(p.url);
      if (
        !url ||
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        url.search ||
        url.hash ||
        Object.keys(p).some((k) => !["name", "url", "expect"].includes(k)) ||
        !Array.isArray(p.expect) ||
        !p.expect.length ||
        !p.expect.every((k) => typeof k === "string" && identifier.test(k))
      ) {
        throw Error("Invalid health endpoint configuration for " + p.name);
      }
    }
  }
}

export function publishable(key, ref) {
  if (typeof key !== "string") return false;
  if (/^sb_publishable_[a-zA-Z0-9_-]+$/.test(key)) return true;
  try {
    const payload = JSON.parse(Buffer.from(key.split(".")[1], "base64url"));
    return (
      key.split(".").length === 3 &&
      payload.role === "anon" &&
      payload.ref === ref
    );
  } catch {
    return false;
  }
}

async function probe(project, keys, request) {
  const { ref, name } = project;
  const headers = { Accept: "application/json", "Cache-Control": "no-cache" };
  let url = project.url;
  if (ref) {
    if (!publishable(keys?.[name], ref))
      return { error: "Missing or invalid public key" };
    headers.apikey = keys[name];
    url = "https://" + ref + ".supabase.co/rest/v1/rpc/awaken_ping";
  }
  try {
    const response = await request(url, {
      method: "GET",
      headers,
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
    if (response.status !== 200) {
      await response.body?.cancel();
      const code = response.status;
      return {
        error: "HTTP " + code,
        retry: [408, 429].includes(code) || code >= 500,
      };
    }
    if (
      !response.headers
        .get("content-type")
        ?.toLowerCase()
        .includes("application/json") ||
      Number(response.headers.get("age")) > 0 ||
      response.headers.get("x-vercel-cache") === "HIT"
    ) {
      await response.body?.cancel();
      return { error: "Cached or non-JSON response" };
    }
    const data = await response.json();
    const ready = ref
      ? data === true
      : project.expect.every((field) => data?.[field] === true);
    return ready ? {} : { error: "Database not ready", retry: true };
  } catch (error) {
    if (error instanceof SyntaxError) return { error: "Invalid JSON" };
    return { error: "Timeout or network error", retry: true };
  }
}

export async function run(
  projects,
  { keys = {}, request = fetch, sleep = wait } = {},
) {
  validate(projects);
  const results = [];
  const queue = [...projects];
  async function worker() {
    while (queue.length) {
      const project = queue.shift();
      const start = Date.now();
      for (let attempt = 1; attempt <= 3; attempt++) {
        const result = await probe(project, keys, request);
        if (result.retry && attempt < 3) {
          await sleep(attempt === 1 ? 3000 : 10000);
          continue;
        }
        results.push({
          name: project.name,
          status: result.error ?? "OK",
          attempt,
          ms: Date.now() - start,
        });
        break;
      }
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(projects.length, 4) }, worker),
  );
  return results;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const projects = JSON.parse(
      await readFile(new URL("projects.json", import.meta.url), "utf8"),
    );
    let keys = {};
    try {
      keys = JSON.parse(process.env.AWAKEN_KEYS || "{}");
    } catch {
      console.error(
        "AWAKEN_KEYS must be a JSON object. Checking keyless endpoints anyway.",
      );
      process.exitCode = 1;
    }
    const results = await run(projects, { keys });
    console.table(results);
    if (results.some((r) => r.status !== "OK")) process.exitCode = 1;
  } catch (error) {
    console.error(
      error instanceof SyntaxError ? "Invalid projects.json" : error.message,
    );
    process.exitCode = 1;
  }
}
