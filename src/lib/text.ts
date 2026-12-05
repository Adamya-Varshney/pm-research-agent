import { createHash } from "crypto";

const SALT = process.env.AUTHOR_SALT ?? "research-agent";

/** Stable pseudonym for an author: the raw handle is never stored. */
export function hashAuthor(source: string, handle: string | undefined | null, fallback: string): string {
  const h = (handle ?? "").trim().toLowerCase().replace(/^[@/]?u\//, "").replace(/^@/, "");
  const basis = h && h !== "[deleted]" ? `${source}:${h}` : `unknown:${fallback}`;
  return createHash("sha256").update(SALT + basis).digest("hex").slice(0, 12);
}

/** Remove obvious personal data before anything is stored or sent to a model. */
export function scrubPII(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]")
    .replace(/\+?\(?\d(?:[\s().-]{0,2}\d){8,14}/g, "[phone]")
    .replace(/(^|\s)\/?u\/[A-Za-z0-9_-]{3,}/g, "$1[user]")
    .replace(/(^|\s)@[A-Za-z0-9_]{2,}/g, "$1[user]");
}

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\p{L}\p{N}'"]+/gu, " ")
    .trim();
}

/** True when `quote` appears word-for-word (ignoring case, punctuation and spacing) in `source`. */
export function quoteInSource(quote: string, source: string): boolean {
  const q = normalize(quote);
  if (q.split(" ").length < 4) return false; // too short to count as evidence
  return normalize(source).includes(q);
}

export function dedupeKey(text: string): string {
  return normalize(text).slice(0, 240);
}

export function truncate(text: string, max: number): string {
  return text.length <= max ? text : text.slice(0, max - 1) + "…";
}
