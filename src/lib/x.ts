import type { Post } from "./types";
import { hashAuthor, scrubPII } from "./text";
import { newId } from "./store";

/**
 * X API v2 recent search (the last 7 days), with an app-only Bearer token.
 * X bills pay-per-use per post returned, so every run has a hard cap on posts read.
 * User objects are never requested: they cost extra and the app does not need handles.
 */
const API = (process.env.X_API_BASE ?? "https://api.x.com").replace(/\/$/, "");
/** USD per post read, for the cost estimate shown before a run. Override if X changes its price. */
export const X_PRICE_PER_POST = Number(process.env.X_PRICE_PER_POST ?? 0.005);
export const X_MAX_POSTS_PER_RUN = 1000;

export function xConfigured() {
  return Boolean(process.env.X_BEARER_TOKEN);
}

export interface XOptions {
  queries: string[];
  /** Posts to read per query (each page returns up to 100). */
  postsPerQuery: number;
  /** Hard cap across all queries in this run; X bills each post returned. */
  maxPosts: number;
  includeReplies: boolean;
  /** Skip posts that carry a link: most promotion does, while people describing their own problem rarely link out. */
  excludeLinks: boolean;
  lang: string;
}

interface Tweet {
  id: string;
  text: string;
  author_id?: string;
  created_at?: string;
  lang?: string;
  public_metrics?: { like_count?: number; retweet_count?: number; reply_count?: number };
  note_tweet?: { text?: string };
}
interface SearchPage {
  data?: Tweet[];
  meta?: { result_count?: number; next_token?: string };
  errors?: { detail?: string; title?: string }[];
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Build an X search query from a plain phrase: no retweets, no ads, one language, optionally no replies or links. */
export function buildXQuery(phrase: string, o: Pick<XOptions, "includeReplies" | "lang"> & { excludeLinks?: boolean }) {
  const clean = phrase.replace(/[()]/g, " ").replace(/\s+/g, " ").trim();
  const words = clean.split(" ");
  // Short phrases match better as an exact phrase; longer ones as all-words-anywhere.
  const core = words.length >= 2 && words.length <= 3 ? `"${clean.replace(/"/g, "")}"` : `(${clean})`;
  const q = `${core} -is:retweet -is:nullcast${o.includeReplies ? "" : " -is:reply"}${o.excludeLinks ? " -has:links" : ""}${o.lang ? ` lang:${o.lang}` : ""}`;
  return q.slice(0, 512);
}

async function search(params: URLSearchParams): Promise<SearchPage> {
  let res: Response;
  try {
    res = await fetch(`${API}/2/tweets/search/recent?${params}`, {
      headers: { Authorization: `Bearer ${process.env.X_BEARER_TOKEN}` },
    });
  } catch (e) {
    throw new Error(`Could not reach the X API: ${(e as Error).message}`);
  }
  const remaining = Number(res.headers.get("x-rate-limit-remaining"));
  const reset = Number(res.headers.get("x-rate-limit-reset"));
  if (res.status === 429) {
    const wait = Number.isFinite(reset) ? Math.max(0, reset * 1000 - Date.now()) : 0;
    throw new Error(`X rate limit hit. Try again in ${wait ? Math.ceil(wait / 60000) : "a few"} minute(s).`);
  }
  const body = (await res.json().catch(() => ({}))) as SearchPage & { title?: string; detail?: string; type?: string };
  const why = [body.title, body.detail].filter(Boolean).join(": ");
  if (res.status === 401) throw new Error("X rejected the bearer token (401). Check X_BEARER_TOKEN in the Developer Console under Keys and tokens.");
  if (res.status === 402 || /credit|billing|payment/i.test(why))
    throw new Error(`X API has no usage credits left for this app${why ? ` (${why})` : ""}. Add credits at console.x.com.`);
  if (res.status === 403) throw new Error(`X refused the request (403)${why ? `: ${why}` : ""}. The app may lack access to recent search.`);
  if (!res.ok) throw new Error(`X API ${res.status}${why ? `: ${why}` : ""}`);
  // Slow down before X has to refuse us.
  if (Number.isFinite(remaining) && remaining < 2 && Number.isFinite(reset)) await sleep(Math.min(60_000, Math.max(0, reset * 1000 - Date.now())));
  return body;
}

/** Strip links and leading @-mentions so near-identical posts dedupe and short ones can be dropped. */
function bodyText(t: Tweet) {
  return (t.note_tweet?.text || t.text).replace(/https?:\/\/t\.co\/\w+/g, "").replace(/^(@\w+\s+)+/, "").trim();
}

export async function collectX(opts: XOptions, onProgress?: (msg: string) => void): Promise<{ posts: Post[]; read: number }> {
  if (!xConfigured()) throw new Error("X is not configured: set X_BEARER_TOKEN, or upload exports instead.");
  const now = new Date().toISOString();
  const seen = new Set<string>();
  const out: Post[] = [];
  const errors: string[] = [];
  let read = 0;

  for (const phrase of opts.queries) {
    let got = 0;
    let next: string | undefined;
    const query = buildXQuery(phrase, opts);
    do {
      const want = Math.min(opts.postsPerQuery - got, opts.maxPosts - read);
      if (want <= 0) break;
      const params = new URLSearchParams({
        query,
        // X requires 10-100; asking for 10 when fewer are wanted costs at most 9 extra reads.
        max_results: String(Math.min(100, Math.max(10, want))),
        "tweet.fields": "created_at,author_id,lang,public_metrics,note_tweet",
      });
      if (next) params.set("next_token", next);
      onProgress?.(`Searching X for ${query}`);
      let page: SearchPage;
      try {
        page = await search(params);
      } catch (e) {
        const msg = (e as Error).message;
        errors.push(msg);
        onProgress?.(`Skipped: ${msg}`);
        if (/token|credits|rate limit|refused/i.test(msg)) throw e;
        break;
      }
      const tweets = page.data ?? [];
      read += tweets.length;
      got += tweets.length;
      for (const t of tweets) {
        const text = bodyText(t);
        if (seen.has(t.id) || text.length < 25) continue;
        seen.add(t.id);
        const m = t.public_metrics ?? {};
        out.push({
          id: newId(),
          source: "x",
          channel: `X search: ${phrase}`,
          url: `https://x.com/i/web/status/${t.id}`,
          authorHash: hashAuthor("x", t.author_id, t.id),
          createdAt: t.created_at,
          text: scrubPII(text),
          score: (m.like_count ?? 0) + (m.retweet_count ?? 0) + (m.reply_count ?? 0),
          collectedAt: now,
        });
      }
      next = page.meta?.next_token;
    } while (next && got < opts.postsPerQuery && read < opts.maxPosts);
    if (read >= opts.maxPosts) {
      onProgress?.(`Stopped at the ${opts.maxPosts}-post cap for this run.`);
      break;
    }
  }
  if (!out.length && errors.length) throw new Error(`X search failed: ${errors[0]}`);
  return { posts: out, read };
}
