import { promises as fs } from "fs";
import path from "path";
import { randomUUID } from "crypto";
import { getStore, type Store } from "@netlify/blobs";
import type { Brief, LogEntry, Study } from "./types";

/**
 * Storage has two backends with the same behaviour:
 * - "fs": one folder per study under DATA_DIR (default ./data/studies). Used locally.
 * - "blobs": Netlify Blobs, because Netlify's functions cannot keep files between requests.
 * STORAGE=fs|blobs picks one explicitly; otherwise Blobs is used when running on Netlify.
 */
const ID_RE = /^[a-z0-9-]{6,40}$/;

function checkId(id: string) {
  if (!ID_RE.test(id)) throw new Error("Invalid study id");
  return id;
}

const notFound = () => Object.assign(new Error("Not found"), { code: "ENOENT" });

export function onNetlify() {
  return Boolean(process.env.NETLIFY || process.env.NETLIFY_BLOBS_CONTEXT || globalThis.netlifyBlobsContext || (process.env.SITE_ID && process.env.DEPLOY_ID));
}

export function storageMode(): "fs" | "blobs" {
  const m = process.env.STORAGE;
  if (m === "fs" || m === "blobs") return m;
  return onNetlify() ? "blobs" : "fs";
}

interface Backend {
  ids(): Promise<string[]>;
  read(id: string): Promise<{ study: Study; etag?: string }>;
  /** Write; with an etag, only if the stored copy is unchanged. Returns false on a conflict. */
  write(study: Study, etag?: string): Promise<boolean>;
  create(study: Study): Promise<void>;
  remove(id: string): Promise<void>;
  putImage(id: string, name: string, bytes: Buffer): Promise<void>;
  getImage(id: string, name: string): Promise<Buffer>;
}

// ---------- files ----------
const ROOT = path.resolve(/*turbopackIgnore: true*/ process.env.DATA_DIR ?? path.join(process.cwd(), "data", "studies"));
const dir = (id: string) => path.join(/*turbopackIgnore: true*/ ROOT, checkId(id));

const files: Backend = {
  async ids() {
    await fs.mkdir(ROOT, { recursive: true });
    return (await fs.readdir(ROOT)).filter((d) => ID_RE.test(d));
  },
  async read(id) {
    const raw = await fs.readFile(path.join(/*turbopackIgnore: true*/ dir(id), "study.json"), "utf8");
    return { study: JSON.parse(raw) as Study };
  },
  async write(study) {
    const file = path.join(/*turbopackIgnore: true*/ dir(study.id), "study.json");
    const tmp = file + "." + randomUUID() + ".tmp";
    try {
      await fs.writeFile(tmp, JSON.stringify(study, null, 2));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "EROFS")
        throw new Error("This host's disk is read-only. On Netlify, set STORAGE=blobs so studies are saved in Netlify Blobs.");
      throw e;
    }
    await fs.rename(tmp, file);
    return true;
  },
  async create(study) {
    await fs.mkdir(dir(study.id), { recursive: true });
    await this.write(study);
  },
  async remove(id) {
    await fs.rm(dir(id), { recursive: true, force: true });
  },
  async putImage(id, name, bytes) {
    await fs.mkdir(path.join(/*turbopackIgnore: true*/ dir(id), "images"), { recursive: true });
    await fs.writeFile(path.join(/*turbopackIgnore: true*/ dir(id), "images", name), bytes);
  },
  async getImage(id, name) {
    return fs.readFile(path.join(/*turbopackIgnore: true*/ dir(id), "images", name));
  },
};

// ---------- Netlify Blobs ----------
// The store is created per call, inside the request, which is where Netlify provides its context.
// NETLIFY_SITE_ID + NETLIFY_BLOBS_TOKEN are a manual fallback if that context is ever missing.
function blobStore(): Store {
  const siteID = process.env.NETLIFY_SITE_ID, token = process.env.NETLIFY_BLOBS_TOKEN;
  return siteID && token
    ? getStore({ name: "studies", consistency: "strong", siteID, token })
    : getStore({ name: "studies", consistency: "strong" });
}
const studyKey = (id: string) => `${checkId(id)}/study.json`;

const blobs: Backend = {
  async ids() {
    const { blobs: list } = await blobStore().list();
    return list.map((b) => b.key).filter((k) => k.endsWith("/study.json")).map((k) => k.split("/")[0]).filter((id) => ID_RE.test(id));
  },
  async read(id) {
    const r = await blobStore().getWithMetadata(studyKey(id), { type: "json" });
    if (!r) throw notFound();
    return { study: r.data as Study, etag: r.etag };
  },
  async write(study, etag) {
    const r = await blobStore().setJSON(studyKey(study.id), study, etag ? { onlyIfMatch: etag } : undefined);
    return r.modified !== false;
  },
  async create(study) {
    await blobStore().setJSON(studyKey(study.id), study, { onlyIfNew: true });
  },
  async remove(id) {
    const store = blobStore();
    const { blobs: list } = await store.list({ prefix: `${checkId(id)}/` });
    await Promise.all(list.map((b) => store.delete(b.key)));
  },
  async putImage(id, name, bytes) {
    const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    await blobStore().set(`${checkId(id)}/images/${name}`, ab);
  },
  async getImage(id, name) {
    const ab = await blobStore().get(`${checkId(id)}/images/${name}`, { type: "arrayBuffer" });
    if (!ab) throw notFound();
    return Buffer.from(ab);
  },
};

const backend = (): Backend => (storageMode() === "blobs" ? blobs : files);

// ---------- API used by the routes ----------
export function newId() {
  return randomUUID().replace(/-/g, "").slice(0, 12);
}

export async function listStudies(): Promise<Pick<Study, "id" | "title" | "updatedAt" | "createdAt">[]> {
  const out = [];
  for (const id of await backend().ids()) {
    try {
      const s = await getStudy(id);
      out.push({ id: s.id, title: s.title, createdAt: s.createdAt, updatedAt: s.updatedAt });
    } catch {
      /* skip unreadable entries */
    }
  }
  return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getStudy(id: string): Promise<Study> {
  return (await backend().read(id)).study;
}

export async function createStudy(title: string, problemStatement: string, context: string): Promise<Study> {
  const now = new Date().toISOString();
  const brief: Brief = {
    problemStatement,
    context,
    approved: false,
    targetUsers: "",
    researchQuestions: [],
    hypotheses: [],
    searchQueries: [],
    subreddits: [],
  };
  const study: Study = {
    id: newId(),
    title,
    createdAt: now,
    updatedAt: now,
    brief,
    posts: [],
    classifications: [],
    insights: [],
    audits: [],
    log: [],
  };
  await backend().create(study);
  return study;
}

// Serialize writes per study within this process; across serverless instances, Blobs writes are
// conditional on the version read (etag) and retried on a conflict.
const locks = new Map<string, Promise<unknown>>();

/** Load a study, apply `fn`, save it. Runs one update at a time per study. */
export async function updateStudy(id: string, fn: (s: Study) => void | Promise<void>): Promise<Study> {
  const prev = locks.get(id) ?? Promise.resolve();
  const next = prev.catch(() => {}).then(async () => {
    const b = backend();
    for (let attempt = 0; attempt < 5; attempt++) {
      const { study, etag } = await b.read(id);
      await fn(study);
      study.updatedAt = new Date().toISOString();
      if (await b.write(study, etag)) return study;
    }
    throw new Error("The study was changed by another request at the same time. Try again.");
  });
  locks.set(id, next);
  try {
    return await next;
  } finally {
    if (locks.get(id) === next) locks.delete(id);
  }
}

export async function deleteStudy(id: string) {
  await backend().remove(id);
}

export function log(s: Study, stage: LogEntry["stage"], summary: string, details?: string) {
  s.log.push({ at: new Date().toISOString(), stage, summary, details });
}

const IMG_EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

export async function saveImage(id: string, mime: string, bytes: Buffer): Promise<string> {
  const ext = IMG_EXT[mime];
  if (!ext) throw new Error("Only PNG, JPEG or WebP images are supported");
  const name = `img-${newId()}.${ext}`;
  await backend().putImage(id, name, bytes);
  return name;
}

export async function readImage(id: string, file: string): Promise<{ bytes: Buffer; mime: string }> {
  if (!/^img-[a-z0-9]+\.(png|jpg|webp)$/.test(file)) throw new Error("Invalid image name");
  const bytes = await backend().getImage(id, file);
  const ext = file.split(".").pop()!;
  const mime = ext === "png" ? "image/png" : ext === "jpg" ? "image/jpeg" : "image/webp";
  return { bytes, mime };
}
