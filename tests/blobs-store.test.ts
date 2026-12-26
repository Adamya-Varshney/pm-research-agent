// Runs the study store against Netlify's local Blobs server, the same API the deployed app uses.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "fs/promises";
import { tmpdir } from "os";
import path from "path";
import { BlobsServer } from "@netlify/blobs/server";

let server: BlobsServer;
let dir: string;

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "blobs-"));
  server = new BlobsServer({ directory: dir, token: "test-token" });
  const { port } = await server.start();
  const url = `http://localhost:${port}`;
  process.env.STORAGE = "blobs";
  process.env.NETLIFY_BLOBS_CONTEXT = Buffer.from(
    JSON.stringify({ edgeURL: url, uncachedEdgeURL: url, siteID: "test-site", token: "test-token" }),
  ).toString("base64");
});

afterAll(async () => {
  await server.stop();
  await rm(dir, { recursive: true, force: true });
  delete process.env.STORAGE;
  delete process.env.NETLIFY_BLOBS_CONTEXT;
});

describe("study store on Netlify Blobs", () => {
  it("creates, lists, updates, stores images and deletes", async () => {
    const store = await import("@/lib/store");
    expect(store.storageMode()).toBe("blobs");

    const s = await store.createStudy("Blobs test", "Late payments", "");
    expect((await store.getStudy(s.id)).title).toBe("Blobs test");
    expect((await store.listStudies()).map((x) => x.id)).toContain(s.id);

    await store.updateStudy(s.id, (st) => { st.title = "Renamed"; });
    expect((await store.getStudy(s.id)).title).toBe("Renamed");

    const name = await store.saveImage(s.id, "image/png", Buffer.from([137, 80, 78, 71, 1, 2, 3]));
    const img = await store.readImage(s.id, name);
    expect(img.mime).toBe("image/png");
    expect([...img.bytes]).toEqual([137, 80, 78, 71, 1, 2, 3]);

    await store.deleteStudy(s.id);
    await expect(store.getStudy(s.id)).rejects.toMatchObject({ code: "ENOENT" });
    expect((await store.listStudies()).map((x) => x.id)).not.toContain(s.id);
  });

  it("keeps every concurrent update (no lost writes)", async () => {
    const store = await import("@/lib/store");
    const s = await store.createStudy("Concurrency", "x", "");
    await Promise.all(Array.from({ length: 8 }, (_, i) =>
      store.updateStudy(s.id, (st) => { st.log.push({ at: new Date().toISOString(), stage: "collect", summary: `w${i}` }); })));
    expect((await store.getStudy(s.id)).log.map((l) => l.summary).sort()).toEqual(["w0", "w1", "w2", "w3", "w4", "w5", "w6", "w7"]);
  });

  it("detects a write that lost a race (etag check)", async () => {
    const { getStore } = await import("@netlify/blobs");
    const b = getStore({ name: "studies", consistency: "strong" });
    await b.setJSON("race/study.json", { v: 1 });
    const first = await b.getWithMetadata("race/study.json", { type: "json" });
    await b.setJSON("race/study.json", { v: 2 }); // someone else writes in between
    const r = await b.setJSON("race/study.json", { v: 3 }, { onlyIfMatch: first!.etag! });
    expect(r.modified).toBe(false);
    expect((await b.get("race/study.json", { type: "json" })).v).toBe(2);
  });
});
