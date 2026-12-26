import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const page = (data: unknown[], next?: string) =>
  new Response(JSON.stringify({ data, meta: { result_count: data.length, ...(next ? { next_token: next } : {}) } }), {
    status: 200,
    headers: { "x-rate-limit-remaining": "400", "x-rate-limit-reset": String(Math.floor(Date.now() / 1000) + 900) },
  });
const tweet = (id: string, text: string, author = "u1") => ({ id, text, author_id: author, created_at: "2026-12-01T10:00:00.000Z", public_metrics: { like_count: 3, retweet_count: 1, reply_count: 2 } });
const opts = { queries: ["late invoice", "chasing unpaid clients every week"], postsPerQuery: 20, maxPosts: 100, includeReplies: false, excludeLinks: false, lang: "en" };

describe("collectX", () => {
  beforeEach(() => {
    vi.resetModules();
    process.env.X_BEARER_TOKEN = "t";
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.X_BEARER_TOKEN;
  });

  it("builds safe queries: phrase match for short phrases, no retweets, ads or replies", async () => {
    const { buildXQuery } = await import("@/lib/x");
    expect(buildXQuery("late invoice", { includeReplies: false, lang: "en" })).toBe('"late invoice" -is:retweet -is:nullcast -is:reply lang:en');
    expect(buildXQuery("clients that never pay (ugh)", { includeReplies: true, lang: "" })).toBe("(clients that never pay ugh) -is:retweet -is:nullcast");
    expect(buildXQuery("x ".repeat(400), { includeReplies: false, lang: "en" }).length).toBeLessThanOrEqual(512);
    expect(buildXQuery("late invoice", { includeReplies: false, excludeLinks: true, lang: "en" })).toBe('"late invoice" -is:retweet -is:nullcast -is:reply -has:links lang:en');
  });

  it("maps posts, paginates, scrubs PII, drops short and duplicate posts, and never stores handles", async () => {
    const calls: URL[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      const u = new URL(url);
      calls.push(u);
      expect((init.headers as Record<string, string>).Authorization).toBe("Bearer t");
      if (u.searchParams.get("query")!.startsWith('"late')) {
        return u.searchParams.get("next_token")
          ? page([tweet("2", "Second page: my clients always pay 60 days late, every time", "u2")])
          : page([tweet("1", "@acme Email me at jo@x.co, I chase every late invoice by hand https://t.co/abc", "alice"), tweet("9", "so true")], "n1");
      }
      return page([tweet("1", "duplicate of an earlier post id should be skipped entirely")]);
    }));
    const { collectX } = await import("@/lib/x");
    const { posts, read } = await collectX(opts);

    expect(read).toBe(4);
    expect(posts.map((p) => p.url)).toEqual(["https://x.com/i/web/status/1", "https://x.com/i/web/status/2"]);
    expect(posts[0]).toMatchObject({ source: "x", channel: "X search: late invoice", score: 6, createdAt: "2026-12-01T10:00:00.000Z" });
    expect(posts[0].text).toBe("Email me at [email], I chase every late invoice by hand");
    expect(JSON.stringify(posts)).not.toMatch(/alice|acme/);
    expect(calls[0].searchParams.get("tweet.fields")).not.toMatch(/username/);
    expect(calls.some((c) => c.searchParams.has("expansions"))).toBe(false);
  });

  it("stops at the per-run cap so a run can't overspend", async () => {
    const f = vi.fn(async () => page(Array.from({ length: 10 }, (_, i) => tweet(`${Math.random()}${i}`, `A long enough post about late invoices number ${i}`)), "more"));
    vi.stubGlobal("fetch", f);
    const { collectX } = await import("@/lib/x");
    const { read } = await collectX({ ...opts, postsPerQuery: 500, maxPosts: 30 });
    expect(read).toBe(30);
    expect(f).toHaveBeenCalledTimes(3);
  });

  it("explains auth, credit and rate-limit failures instead of returning nothing", async () => {
    const { collectX } = await import("@/lib/x");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 401 })));
    await expect(collectX(opts)).rejects.toThrow(/bearer token/);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ title: "CreditsDepleted", detail: "Your enrolled account does not have any credits" }), { status: 402 })));
    await expect(collectX(opts)).rejects.toThrow(/no usage credits/);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 429, headers: { "x-rate-limit-reset": String(Math.floor(Date.now() / 1000) + 300) } })));
    await expect(collectX(opts)).rejects.toThrow(/rate limit.*5 minute/);
  });

  it("refuses to run without a token", async () => {
    delete process.env.X_BEARER_TOKEN;
    const { collectX } = await import("@/lib/x");
    await expect(collectX(opts)).rejects.toThrow(/not configured/);
  });
});
