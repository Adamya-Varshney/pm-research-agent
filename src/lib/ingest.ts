import Papa from "papaparse";
import type { Post, Source } from "./types";
import { dedupeKey, hashAuthor, scrubPII } from "./text";
import { newId } from "./store";

const PICK = {
  text: ["text", "body", "content", "comment", "message", "post", "selftext", "answer", "response"],
  title: ["title", "subject", "headline"],
  author: ["author", "user", "username", "handle", "name", "screen_name"],
  url: ["url", "link", "permalink"],
  date: ["date", "created", "created_at", "createdat", "timestamp", "time", "posted"],
  channel: ["channel", "group", "subreddit", "community", "forum"],
  score: ["score", "likes", "upvotes", "reactions", "favorites", "retweets"],
};

function pick(row: Record<string, unknown>, keys: string[]): string | undefined {
  const lower = Object.fromEntries(Object.entries(row).map(([k, v]) => [k.toLowerCase().trim(), v]));
  for (const k of keys) {
    const v = lower[k];
    if (v !== undefined && v !== null && String(v).trim() !== "") return String(v).trim();
  }
  return undefined;
}

function toDate(v?: string): string | undefined {
  if (!v) return undefined;
  const n = Number(v);
  const d = Number.isFinite(n) && n > 1e9 ? new Date(n < 1e12 ? n * 1000 : n) : new Date(v);
  return isNaN(d.getTime()) ? undefined : d.toISOString();
}

export function rowsToPosts(rows: Record<string, unknown>[], source: Source, channel?: string): Post[] {
  const now = new Date().toISOString();
  const out: Post[] = [];
  rows.forEach((row, i) => {
    const text = pick(row, PICK.text);
    if (!text || text.length < 15) return;
    const title = pick(row, PICK.title);
    out.push({
      id: newId(),
      source,
      channel: pick(row, PICK.channel) ?? channel,
      url: pick(row, PICK.url),
      authorHash: hashAuthor(source, pick(row, PICK.author), `${i}:${text.slice(0, 80)}`),
      createdAt: toDate(pick(row, PICK.date)),
      title: title ? scrubPII(title) : undefined,
      text: scrubPII(text),
      score: Number(pick(row, PICK.score)) || undefined,
      collectedAt: now,
    });
  });
  return out;
}

/** Parse an uploaded CSV, JSON array, or pasted text (posts separated by blank lines or ---). */
export function parseUpload(content: string, kind: "csv" | "json" | "text", source: Source, channel?: string): Post[] {
  if (kind === "csv") {
    const parsed = Papa.parse<Record<string, unknown>>(content, { header: true, skipEmptyLines: true });
    return rowsToPosts(parsed.data, source, channel);
  }
  if (kind === "json") {
    const data = JSON.parse(content);
    const rows = Array.isArray(data) ? data : Array.isArray(data?.posts) ? data.posts : null;
    if (!rows) throw new Error("JSON must be an array of objects, or { posts: [...] }");
    return rowsToPosts(rows, source, channel);
  }
  const blocks = content
    .split(/\n\s*(?:-{3,}\s*)?\n/)
    .map((b) => b.trim())
    .filter(Boolean);
  return rowsToPosts(blocks.map((text) => ({ text })), source, channel);
}

/** Merge new posts into existing ones, dropping near-duplicates (same normalized opening text). */
export function mergePosts(existing: Post[], incoming: Post[]): { posts: Post[]; added: number; duplicates: number } {
  const seen = new Set(existing.map((p) => dedupeKey((p.title ?? "") + " " + p.text)));
  const seenUrl = new Set(existing.map((p) => p.url).filter(Boolean));
  let added = 0;
  let duplicates = 0;
  const posts = [...existing];
  for (const p of incoming) {
    const key = dedupeKey((p.title ?? "") + " " + p.text);
    if (seen.has(key) || (p.url && seenUrl.has(p.url))) {
      duplicates++;
      continue;
    }
    seen.add(key);
    if (p.url) seenUrl.add(p.url);
    posts.push(p);
    added++;
  }
  return { posts, added, duplicates };
}
