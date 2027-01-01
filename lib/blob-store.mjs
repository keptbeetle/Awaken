import { Fault } from "./monitor.mjs";

const path = "awaken/state-v1.json";

export function blobStore({ get, put }) {
  return {
    async read() {
      const blob = await get(path, { access: "private", useCache: false });
      if (!blob) return {};
      // Downloads may weaken the same object ETag for content encoding.
      // Conditional writes require the strong object tag.
      const tag = blob.blob.etag?.replace(/^W\//, "");
      if (!tag) throw new Fault(503, "Monitor storage version unavailable");
      const state = await new Response(blob.stream).json();
      return { state, tag };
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
}
