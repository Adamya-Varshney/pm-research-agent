import { getStudy, log, updateStudy } from "@/lib/store";
import { collectX, X_MAX_POSTS_PER_RUN, X_PRICE_PER_POST } from "@/lib/x";
import { mergePosts } from "@/lib/ingest";
import { handle } from "@/lib/http";

export const maxDuration = 300;

const clamp = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : d;
};

/** Collect recent posts (last 7 days) from X with the brief's search queries, under a hard per-run cap. */
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/studies/[id]/x">) => {
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  const study = await getStudy(id);
  if (!study.brief.approved) throw new Error("Approve the research brief before collecting data.");
  const queries = study.brief.searchQueries;
  if (!queries.length) throw new Error("The brief has no search queries.");
  const opts = {
    queries,
    postsPerQuery: clamp(body.postsPerQuery, 10, 500, 25),
    maxPosts: clamp(body.maxPosts, 10, X_MAX_POSTS_PER_RUN, 200),
    includeReplies: Boolean(body.includeReplies),
    excludeLinks: body.excludeLinks !== false,
    lang: typeof body.lang === "string" && /^[a-z]{2}$/.test(body.lang) ? body.lang : "en",
  };
  const progress: string[] = [];
  const { posts, read } = await collectX(opts, (m) => progress.push(m));
  const cost = Math.round(read * X_PRICE_PER_POST * 100) / 100;
  let added = 0, duplicates = 0;
  const s = await updateStudy(id, (s) => {
    const r = mergePosts(s.posts, posts);
    s.posts = r.posts;
    added = r.added;
    duplicates = r.duplicates;
    log(s, "collect", `X: ${read} posts read (about $${cost.toFixed(2)}), ${posts.length} usable, ${added} new, ${duplicates} duplicates skipped`,
      `Recent search (last 7 days). Queries: ${queries.join("; ")}. Language: ${opts.lang}. Replies ${opts.includeReplies ? "included" : "excluded"}. Posts with links ${opts.excludeLinks ? "excluded" : "included"}. Cap: ${opts.maxPosts} posts.`);
  });
  return Response.json({ study: s, read, fetched: posts.length, added, duplicates, cost, progress });
});
