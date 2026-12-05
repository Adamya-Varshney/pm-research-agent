import { getStudy, log, updateStudy } from "@/lib/store";
import { collectReddit } from "@/lib/reddit";
import { mergePosts } from "@/lib/ingest";
import { handle } from "@/lib/http";

export const maxDuration = 300;

const clamp = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : d;
};

export const POST = handle(async (req: Request, ctx: RouteContext<"/api/studies/[id]/reddit">) => {
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  const study = await getStudy(id);
  if (!study.brief.approved) throw new Error("Approve the research brief before collecting data.");
  const queries = study.brief.searchQueries;
  if (!queries.length) throw new Error("The brief has no search queries.");
  const timeframe = ["month", "year", "all"].includes(body.timeframe) ? body.timeframe : "year";
  const opts = {
    queries,
    subreddits: study.brief.subreddits,
    timeframe,
    postsPerQuery: clamp(body.postsPerQuery, 5, 100, 15),
    threadsWithComments: clamp(body.threadsWithComments, 0, 50, 12),
    commentsPerThread: clamp(body.commentsPerThread, 0, 50, 10),
  };
  const progress: string[] = [];
  const posts = await collectReddit(opts, (m) => progress.push(m));
  let added = 0, duplicates = 0;
  const s = await updateStudy(id, (s) => {
    const r = mergePosts(s.posts, posts);
    s.posts = r.posts;
    added = r.added;
    duplicates = r.duplicates;
    log(s, "collect", `Reddit: ${posts.length} fetched, ${added} new, ${duplicates} duplicates skipped`,
      `Queries: ${queries.join("; ")}. Subreddits: ${opts.subreddits.join(", ") || "all"}. Timeframe: ${timeframe}.`);
  });
  return Response.json({ study: s, fetched: posts.length, added, duplicates, progress });
});
