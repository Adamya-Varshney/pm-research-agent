import type { Post } from "./types";
import { hashAuthor, scrubPII } from "./text";
import { newId } from "./store";

/**
 * Reddit Data API client using app-only OAuth (client_credentials).
 * Personal, non-commercial use under Reddit's free tier. Never scrapes HTML.
 */
const UA = process.env.REDDIT_USER_AGENT ?? "web:research-agent:0.1 (personal research tool)";

export function redditConfigured() {
  return Boolean(process.env.REDDIT_CLIENT_ID && process.env.REDDIT_CLIENT_SECRET);
}

let token: { value: string; expires: number } | null = null;

async function getToken(): Promise<string> {
  if (token && token.expires > Date.now() + 60_000) return token.value;
  const id = process.env.REDDIT_CLIENT_ID;
  const secret = process.env.REDDIT_CLIENT_SECRET;
  if (!id || !secret) throw new Error("Reddit is not configured: set REDDIT_CLIENT_ID and REDDIT_CLIENT_SECRET.");
  const res = await fetch("https://www.reddit.com/api/v1/access_token", {
    method: "POST",
    headers: {
      Authorization: "Basic " + Buffer.from(`${id}:${secret}`).toString("base64"),
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": UA,
    },
    body: "grant_type=client_credentials",
  });
  if (!res.ok) throw new Error(`Reddit auth failed (${res.status}). Check the app's client id and secret.`);
  const data = (await res.json()) as { access_token: string; expires_in: number };
  token = { value: data.access_token, expires: Date.now() + data.expires_in * 1000 };
  return token.value;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function api(pathAndQuery: string): Promise<unknown> {
  const res = await fetch(`https://oauth.reddit.com${pathAndQuery}`, {
    headers: { Authorization: `Bearer ${await getToken()}`, "User-Agent": UA },
  });
  // Respect Reddit's rate-limit headers rather than guessing.
  const remaining = Number(res.headers.get("x-ratelimit-remaining"));
  const reset = Number(res.headers.get("x-ratelimit-reset"));
  if (Number.isFinite(remaining) && remaining < 3 && Number.isFinite(reset)) await sleep((reset + 1) * 1000);
  if (res.status === 429) throw new Error("Reddit rate limit hit. Try again in a minute.");
  if (!res.ok) throw new Error(`Reddit API ${res.status} for ${pathAndQuery.split("?")[0]}`);
  return res.json();
}

interface Thing {
  kind: string;
  data: Record<string, unknown>;
}
type Listing = { data: { children: Thing[] } };

export interface RedditOptions {
  queries: string[];
  subreddits: string[];
  timeframe: "month" | "year" | "all";
  postsPerQuery: number;
  /** Fetch top comments for this many of the most-discussed posts. */
  threadsWithComments: number;
  commentsPerThread: number;
}

function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}

export async function collectReddit(opts: RedditOptions, onProgress?: (msg: string) => void): Promise<Post[]> {
  if (!redditConfigured()) throw new Error("Reddit is not configured: set REDDIT_CLIENT_ID and REDDIT_CLIENT_SECRET, or upload exports instead.");
  const errors: string[] = [];
  const now = new Date().toISOString();
  const posts = new Map<string, Post & { _comments: number; _rid: string }>();
  const scopes = opts.subreddits.length ? opts.subreddits.map((s) => s.replace(/^r\//i, "")) : [null];

  for (const q of opts.queries) {
    for (const sub of scopes) {
      const params = new URLSearchParams({ q, sort: "relevance", t: opts.timeframe, limit: String(opts.postsPerQuery), type: "link", raw_json: "1" });
      if (sub) params.set("restrict_sr", "on");
      const path = sub ? `/r/${encodeURIComponent(sub)}/search` : "/search";
      onProgress?.(`Searching ${sub ? "r/" + sub : "all of Reddit"} for "${q}"`);
      let listing: Listing;
      try {
        listing = (await api(`${path}?${params}`)) as Listing;
      } catch (e) {
        errors.push((e as Error).message);
        onProgress?.(`Skipped: ${(e as Error).message}`);
        if (/auth failed|rate limit/i.test((e as Error).message)) throw e;
        continue;
      }
      for (const { data: d } of listing.data.children) {
        if (d.over_18 || posts.has(str(d.id))) continue;
        const body = str(d.selftext);
        const text = [body].filter((t) => t && t !== "[removed]" && t !== "[deleted]").join("\n");
        posts.set(str(d.id), {
          id: newId(),
          _rid: str(d.id),
          _comments: Number(d.num_comments) || 0,
          source: "reddit",
          channel: "r/" + str(d.subreddit),
          url: "https://www.reddit.com" + str(d.permalink),
          authorHash: hashAuthor("reddit", str(d.author), str(d.id)),
          createdAt: new Date(Number(d.created_utc) * 1000).toISOString(),
          title: scrubPII(str(d.title)),
          text: scrubPII(text || str(d.title)),
          score: Number(d.score) || 0,
          collectedAt: now,
        });
      }
    }
  }

  if (posts.size === 0 && errors.length) throw new Error(`Reddit search failed: ${errors[0]}`);
  const out: Post[] = [];
  const threads = [...posts.values()].sort((a, b) => b._comments - a._comments).slice(0, opts.threadsWithComments);
  for (const t of threads) {
    onProgress?.(`Reading comments on "${(t.title ?? "").slice(0, 60)}"`);
    try {
      const res = (await api(`/comments/${t._rid}?limit=${opts.commentsPerThread}&depth=1&sort=top&raw_json=1`)) as Listing[];
      for (const { kind, data: c } of res[1]?.data.children ?? []) {
        const body = str(c.body);
        if (kind !== "t1" || !body || body === "[removed]" || body === "[deleted]" || body.length < 25) continue;
        out.push({
          id: newId(),
          source: "reddit",
          channel: t.channel,
          url: "https://www.reddit.com" + str(c.permalink),
          authorHash: hashAuthor("reddit", str(c.author), str(c.id)),
          createdAt: new Date(Number(c.created_utc) * 1000).toISOString(),
          title: undefined,
          text: scrubPII(body),
          score: Number(c.score) || 0,
          collectedAt: now,
        });
      }
    } catch (e) {
      onProgress?.(`Skipped comments: ${(e as Error).message}`);
    }
  }
  for (const p of posts.values()) {
    const { _comments: _c, _rid: _r, ...post } = p;
    void _c;
    void _r;
    out.push(post);
  }
  return out;
}
