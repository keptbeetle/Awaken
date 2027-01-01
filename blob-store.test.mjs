import test from "node:test";
import assert from "node:assert/strict";
import { blobStore } from "./lib/blob-store.mjs";

for (const etag of ['W/"version-one"', '"version-one"']) {
  test("normalises conditional-write ETag " + etag, async () => {
    let saved;
    const store = blobStore({
      get: async () => ({
        blob: { etag },
        stream: new Response(JSON.stringify({ revision: 1 })).body,
      }),
      put: async (...args) => (saved = args),
    });
    const { state, tag } = await store.read();
    assert.deepEqual(state, { revision: 1 });
    assert.equal(tag, '"version-one"');
    await store.write({ revision: 2 }, tag);
    assert.equal(saved[2].ifMatch, '"version-one"');
    assert.equal(saved[2].access, "private");
    assert.equal(saved[2].addRandomSuffix, false);
    assert.equal(saved[2].allowOverwrite, undefined);
  });
}

test("first write cannot overwrite existing history", async () => {
  let options;
  const store = blobStore({
    get: async () => null,
    put: async (_, __, opts) => (options = opts),
  });
  assert.deepEqual(await store.read(), {});
  await store.write({ revision: 1 });
  assert.equal(options.allowOverwrite, false);
  assert.equal(options.ifMatch, undefined);
});

test("missing ETag fails without allowing an unconditional write", async () => {
  const store = blobStore({
    get: async () => ({ blob: {}, stream: new Response("{}").body }),
  });
  await assert.rejects(store.read(), { code: 503 });
});

test("a real concurrent update still rejects a stale save", async () => {
  const store = blobStore({
    put: async () => {
      const error = new Error("precondition failed");
      error.name = "BlobPreconditionFailedError";
      throw error;
    },
  });
  await assert.rejects(store.write({}, '"stale"'), { code: 409 });
});
