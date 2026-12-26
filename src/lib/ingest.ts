import Papa from "papaparse";
import type { Post, Source } from "./types";
import { dedupeKey, hashAuthor, scrubPII } from "./text";
import { newId } from "./store";

// Column names are normalised before matching (lowercase, letters and digits only), so "created_utc",
// "Created UTC" and "createdUtc" all read as "createdutc". Nested objects are flattened one level
// ({ author: { userName } } becomes "authorusername") so scraper exports keep distinct authors.
const PICK = {
  text: ["text", "fulltext", "body", "selftext", "content", "message", "comment", "commentbody", "post", "posttext", "description", "caption", "review", "answer", "response", "quote", "note", "notes", "observation", "transcript", "verbatim", "feedback"],
  title: ["title", "linktitle", "subject", "headline"],
  author: ["author", "authorusername", "authorscreenname", "authorhandle", "authorname", "authorid", "username", "user", "userusername", "userscreenname", "username", "handle", "screenname", "fromname", "from", "fromid", "name", "participant", "participantid", "respondent", "respondentid", "interviewee"],
  url: ["url", "permalink", "permalinkurl", "posturl", "tweeturl", "link"],
  date: ["date", "createdutc", "createdat", "created", "createdtime", "timestamp", "publishedat", "postedat", "posted", "datetime", "time"],
  channel: ["channel", "subreddit", "groupname", "group", "community", "forum"],
  score: ["score", "ups", "upvotes", "likes", "likecount", "favoritecount", "favorites", "reactions", "reactioncount", "points", "retweets", "retweetcount"],
};

const norm = (k: string) => k.replace(/^\uFEFF/, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const REMOVED = /^\[(removed|deleted)\]$/i;

function flatten(row: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  const put = (k: string, v: unknown) => {
    if (v === undefined || v === null || typeof v === "object") return;
    const sv = String(v).trim();
    if (sv && !(k in out)) out[k] = sv;
  };
  for (const [k, v] of Object.entries(row)) {
    const nk = norm(k);
    if (v && typeof v === "object" && !Array.isArray(v)) for (const [k2, v2] of Object.entries(v as Record<string, unknown>)) put(nk + norm(k2), v2);
    else put(nk, v);
  }
  return out;
}

const pick = (row: Record<string, string>, keys: string[]) => keys.map((k) => row[k]).find((v) => v !== undefined);

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (t: string) =>
  t.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) =>
    e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTITIES[e.toLowerCase()] ?? m);

function toDate(v?: string): string | undefined {
  if (!v) return undefined;
  const n = Number(v);
  const d = Number.isFinite(n) && n > 1e9 ? new Date(n < 1e12 ? n * 1000 : n) : new Date(v);
  return isNaN(d.getTime()) ? undefined : d.toISOString();
}

function toUrl(v: string | undefined, source: Source): string | undefined {
  if (!v) return undefined;
  // X links carry the author's handle (x.com/<handle>/status/<id>); keep only the post id, as the X collector does.
  const tweet = v.match(/^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/[^/]+\/status(?:es)?\/(\d+)/i);
  if (tweet) return `https://x.com/i/web/status/${tweet[1]}`;
  if (/^https?:\/\//i.test(v)) return v;
  if (source === "reddit" && v.startsWith("/r/")) return `https://www.reddit.com${v}`;
  return undefined;
}

export function rowsToPosts(rows: Record<string, unknown>[], source: Source, channel?: string): Post[] {
  const now = new Date().toISOString();
  const out: Post[] = [];
  rows.forEach((raw, i) => {
    if (!raw || typeof raw !== "object") return;
    const row = flatten(raw);
    let body = pick(row, PICK.text);
    if (body && REMOVED.test(body)) body = undefined;
    let title = pick(row, PICK.title);
    // A title-only post (common on Reddit) is still a user's own words: use the title as the text.
    if (!body && title) [body, title] = [title, undefined];
    const text = body ? decode(body) : undefined;
    if (!text || text.length < 15) return;
    out.push({
      id: newId(),
      source,
      channel: pick(row, PICK.channel) ?? channel,
      url: toUrl(pick(row, PICK.url), source),
      authorHash: hashAuthor(source, pick(row, PICK.author), `${i}:${text.slice(0, 80)}`),
      createdAt: toDate(pick(row, PICK.date)),
      title: title ? scrubPII(decode(title)) : undefined,
      text: scrubPII(text),
      score: Number((pick(row, PICK.score) ?? "").replace(/[,\s]/g, "")) || undefined,
      collectedAt: now,
    });
  });
  return out;
}

/** Find the rows in common JSON export shapes: an array, { posts|data|items|results|tweets: [...] }, or Reddit listings. */
function jsonRows(data: unknown): Record<string, unknown>[] | null {
  if (Array.isArray(data)) {
    // Reddit's thread JSON is an array of listings: [post listing, comments listing].
    if (data.length && data.every((d) => d && typeof d === "object" && (d as { kind?: string }).kind === "Listing")) return data.flatMap((d) => jsonRows(d) ?? []);
    return data as Record<string, unknown>[];
  }
  if (!data || typeof data !== "object") return null;
  const o = data as Record<string, unknown>;
  if (o.kind === "Listing" && o.data && typeof o.data === "object") {
    const children = (o.data as { children?: { data?: Record<string, unknown> }[] }).children ?? [];
    return children.map((c) => c.data).filter((d): d is Record<string, unknown> => !!d);
  }
  for (const k of ["posts", "data", "items", "results", "tweets", "comments"]) if (Array.isArray(o[k])) return o[k] as Record<string, unknown>[];
  return null;
}

/** Parse an uploaded CSV, JSON array, or pasted text (posts separated by blank lines or ---). */
export function parseUpload(content: string, kind: "csv" | "json" | "text", source: Source, channel?: string): Post[] {
  content = content.replace(/^\uFEFF/, "");
  if (kind === "csv") {
    const parsed = Papa.parse<Record<string, unknown>>(content, { header: true, skipEmptyLines: true });
    return rowsToPosts(parsed.data, source, channel);
  }
  if (kind === "json") {
    let data: unknown;
    try {
      data = JSON.parse(content);
    } catch {
      // JSON Lines (one object per line), the usual format of scraper exports.
      try {
        data = content.split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l));
      } catch {
        throw new Error("The file isn't valid JSON or JSON Lines.");
      }
    }
    const rows = jsonRows(data);
    if (!rows) throw new Error("JSON must be an array of objects, { posts: [...] }, or a Reddit listing.");
    return rowsToPosts(rows, source, channel);
  }
  const blocks = content
    .split(/\n\s*(?:-{3,}\s*)?\n/)
    .map((b) => b.trim())
    .filter(Boolean);
  // Interview and survey notes: a block that starts with a participant label ("P3: …", "Participant 3 – …",
  // "Interviewee 3: …", "R12: …") is credited to that person, so ten quotes from one interviewee count as one
  // author, not ten. Without a label, each block counts as its own author, as before.
  if (source === "interview" || source === "survey") {
    return rowsToPosts(blocks.map((b) => {
      const m = b.match(SPEAKER);
      return m ? { text: b.slice(m[0].length).trim(), author: `participant-${m[1].toLowerCase()}` } : { text: b };
    }).filter((r) => r.text), source, channel);
  }
  return rowsToPosts(blocks.map((text) => ({ text })), source, channel);
}

const SPEAKER = /^\s*(?:\*\*)?(?:participant|interviewee|respondent|p|r)\s*#?\s*(\d{1,4})(?:\*\*)?\s*[:\-–—)]\s*/i;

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
