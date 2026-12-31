import { get, put } from "@vercel/blob";
import base from "../projects.json" with { type: "json" };
import { monitor, Fault } from "./monitor.mjs";
const path = "awaken/state-v1.json";
const store = {
  async read() {
    const blob = await get(path, { access: "private", useCache: false });
    if (!blob) return {};
    const state = await new Response(blob.stream).json();
    return { state, tag: blob.blob.etag };
  },
  async write(s, tag) {
    try {
      await put(path, JSON.stringify(s), {
        access: "private",
        contentType: "application/json",
        addRandomSuffix: false,
        ...(tag ? { ifMatch: tag } : { allowOverwrite: false }),
      });
    } catch (e) {
      if (
        e.name === "BlobPreconditionFailedError" ||
        /already exists|precondition/i.test(e.message)
      )
        throw new Fault(409, "Concurrent update. Refresh and try again.");
      throw e;
    }
  },
};
const dispatch = monitor({ base, env: process.env, store });
export function endpoint(kind, method) {
  return async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (req.method !== method)
      return res.status(405).json({ error: "Unsupported method" });
    try {
      if (
        method === "POST" &&
        (!req.headers["content-type"]?.startsWith("application/json") ||
          Number(req.headers["content-length"]) > 32768)
      )
        throw new Fault(400, "Invalid JSON request");
      const data = await dispatch({
        kind,
        auth: req.headers.authorization,
        body: method === "POST" ? req.body : {},
      });
      if (kind === "status" && data.projects.every((p) => p.rows.length))
        res.setHeader("Vercel-CDN-Cache-Control", "public, s-maxage=60");
      return res
        .status(kind === "backup" && data.failed.length ? 503 : 200)
        .json(data);
    } catch (e) {
      const known = e instanceof Fault;
      if (!known) console.error("Monitor unavailable", e.name);
      return res
        .status(known ? e.code : 503)
        .json({ error: known ? e.message : "Monitor temporarily unavailable" });
    }
  };
}
