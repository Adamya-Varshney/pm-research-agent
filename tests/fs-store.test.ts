// The local file store must keep working exactly as before the Netlify Blobs option was added.
import { afterAll, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import path from "path";

const dir = mkdtempSync(path.join(tmpdir(), "studies-"));
vi.stubEnv("STORAGE", "fs");
vi.stubEnv("DATA_DIR", dir);
afterAll(() => { vi.unstubAllEnvs(); rmSync(dir, { recursive: true, force: true }); });

describe("study store on local files", () => {
  it("creates, updates, stores images and deletes", async () => {
    const store = await import("@/lib/store");
    expect(store.storageMode()).toBe("fs");
    const s = await store.createStudy("Files test", "Late payments", "");
    await Promise.all([1, 2, 3].map((i) => store.updateStudy(s.id, (st) => { st.log.push({ at: "", stage: "collect", summary: `w${i}` }); })));
    expect((await store.getStudy(s.id)).log).toHaveLength(3);
    expect((await store.listStudies()).map((x) => x.id)).toEqual([s.id]);
    const name = await store.saveImage(s.id, "image/webp", Buffer.from([1, 2, 3]));
    expect([...(await store.readImage(s.id, name)).bytes]).toEqual([1, 2, 3]);
    await store.deleteStudy(s.id);
    await expect(store.getStudy(s.id)).rejects.toMatchObject({ code: "ENOENT" });
  });
});
