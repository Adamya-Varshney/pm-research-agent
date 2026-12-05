import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const listing = (children: unknown[]) => ({ data: { children } });

describe("collectReddit", () => {
  beforeEach(() => {
    vi.resetModules();
    process.env.REDDIT_CLIENT_ID = "id";
    process.env.REDDIT_CLIENT_SECRET = "secret";
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.REDDIT_CLIENT_ID;
    delete process.env.REDDIT_CLIENT_SECRET;
  });

  it("maps posts and comments, skips NSFW, deleted and duplicate content, and never stores handles", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      calls.push(url);
      const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "x-ratelimit-remaining": "90" } });
      if (url.includes("access_token")) return ok({ access_token: "t", expires_in: 3600 });
      if (url.includes("/search")) return ok(listing([
        { kind: "t3", data: { id: "a1", title: "Clients never pay on time", selftext: "Email me at a@b.co about it", author: "Alice", permalink: "/r/freelance/comments/a1/x/", created_utc: 1764000000, score: 40, subreddit: "freelance", num_comments: 12 } },
        { kind: "t3", data: { id: "a2", title: "nsfw", selftext: "x", author: "b", permalink: "/p", created_utc: 1, subreddit: "s", over_18: true } },
        { kind: "t3", data: { id: "a1", title: "dupe", selftext: "", author: "c", permalink: "/p", created_utc: 1, subreddit: "s" } },
      ]));
      if (url.includes("/comments/a1")) return ok([listing([]), listing([
        { kind: "t1", data: { id: "c1", body: "Same here, I chase invoices every single week", author: "Bob", permalink: "/r/freelance/comments/a1/x/c1/", created_utc: 1764000100, score: 5 } },
        { kind: "t1", data: { id: "c2", body: "[deleted]", author: "[deleted]", permalink: "/p", created_utc: 1 } },
        { kind: "more", data: {} },
      ])]);
      return new Response("not found", { status: 404 });
    }));
    const { collectReddit } = await import("@/lib/reddit");
    const posts = await collectReddit({ queries: ["late payments"], subreddits: ["r/freelance"], timeframe: "year", postsPerQuery: 10, threadsWithComments: 5, commentsPerThread: 10 });

    expect(posts).toHaveLength(2);
    const post = posts.find((p) => p.title)!;
    expect(post).toMatchObject({ source: "reddit", channel: "r/freelance", url: "https://www.reddit.com/r/freelance/comments/a1/x/", score: 40 });
    expect(post.text).toContain("[email]");
    expect(JSON.stringify(posts)).not.toMatch(/Alice|Bob/);
    expect(calls.some((u) => u.includes("/r/freelance/search") && u.includes("restrict_sr=on"))).toBe(true);
  });

  it("refuses to run without credentials", async () => {
    delete process.env.REDDIT_CLIENT_ID;
    const { collectReddit } = await import("@/lib/reddit");
    await expect(collectReddit({ queries: ["x"], subreddits: [], timeframe: "year", postsPerQuery: 5, threadsWithComments: 0, commentsPerThread: 0 })).rejects.toThrow(/not configured/);
  });

  it("surfaces an auth failure instead of returning nothing", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("no", { status: 401 })));
    const { collectReddit } = await import("@/lib/reddit");
    await expect(collectReddit({ queries: ["x"], subreddits: [], timeframe: "year", postsPerQuery: 5, threadsWithComments: 0, commentsPerThread: 0 })).rejects.toThrow(/auth failed/);
  });
});
