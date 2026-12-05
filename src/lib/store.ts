import { promises as fs } from "fs";
import path from "path";
import { randomUUID } from "crypto";
import type { Brief, LogEntry, Study } from "./types";

/** File-based storage: one folder per study under DATA_DIR (default ./data/studies). */
const ROOT = path.resolve(/*turbopackIgnore: true*/ process.env.DATA_DIR ?? path.join(process.cwd(), "data", "studies"));
const ID_RE = /^[a-z0-9-]{6,40}$/;

function dir(id: string) {
  if (!ID_RE.test(id)) throw new Error("Invalid study id");
  return path.join(/*turbopackIgnore: true*/ ROOT, id);
}

export function newId() {
  return randomUUID().replace(/-/g, "").slice(0, 12);
}

export async function listStudies(): Promise<Pick<Study, "id" | "title" | "updatedAt" | "createdAt">[]> {
  await fs.mkdir(ROOT, { recursive: true });
  const ids = (await fs.readdir(ROOT)).filter((d) => ID_RE.test(d));
  const out = [];
  for (const id of ids) {
    try {
      const s = await getStudy(id);
      out.push({ id: s.id, title: s.title, createdAt: s.createdAt, updatedAt: s.updatedAt });
    } catch {
      /* skip unreadable folders */
    }
  }
  return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getStudy(id: string): Promise<Study> {
  const raw = await fs.readFile(path.join(/*turbopackIgnore: true*/ dir(id), "study.json"), "utf8");
  return JSON.parse(raw) as Study;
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
  await fs.mkdir(dir(study.id), { recursive: true });
  await write(study);
  return study;
}

async function write(study: Study) {
  study.updatedAt = new Date().toISOString();
  const file = path.join(/*turbopackIgnore: true*/ dir(study.id), "study.json");
  const tmp = file + "." + randomUUID() + ".tmp";
  await fs.writeFile(tmp, JSON.stringify(study, null, 2));
  await fs.rename(tmp, file);
}

// Serialize writes per study so concurrent requests can't clobber each other.
const locks = new Map<string, Promise<unknown>>();

/** Load a study, apply `fn`, save it. Runs one update at a time per study. */
export async function updateStudy(id: string, fn: (s: Study) => void | Promise<void>): Promise<Study> {
  const prev = locks.get(id) ?? Promise.resolve();
  const next = prev.catch(() => {}).then(async () => {
    const s = await getStudy(id);
    await fn(s);
    await write(s);
    return s;
  });
  locks.set(id, next);
  try {
    return await next;
  } finally {
    if (locks.get(id) === next) locks.delete(id);
  }
}

export async function deleteStudy(id: string) {
  await fs.rm(dir(id), { recursive: true, force: true });
}

export function log(s: Study, stage: LogEntry["stage"], summary: string, details?: string) {
  s.log.push({ at: new Date().toISOString(), stage, summary, details });
}

const IMG_EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

export async function saveImage(id: string, mime: string, bytes: Buffer): Promise<string> {
  const ext = IMG_EXT[mime];
  if (!ext) throw new Error("Only PNG, JPEG or WebP images are supported");
  const name = `img-${newId()}.${ext}`;
  await fs.mkdir(path.join(/*turbopackIgnore: true*/ dir(id), "images"), { recursive: true });
  await fs.writeFile(path.join(/*turbopackIgnore: true*/ dir(id), "images", name), bytes);
  return name;
}

export async function readImage(id: string, file: string): Promise<{ bytes: Buffer; mime: string }> {
  if (!/^img-[a-z0-9]+\.(png|jpg|webp)$/.test(file)) throw new Error("Invalid image name");
  const bytes = await fs.readFile(path.join(/*turbopackIgnore: true*/ dir(id), "images", file));
  const ext = file.split(".").pop()!;
  const mime = ext === "png" ? "image/png" : ext === "jpg" ? "image/jpeg" : "image/webp";
  return { bytes, mime };
}
