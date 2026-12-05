import { log, updateStudy } from "@/lib/store";
import { handle } from "@/lib/http";

/** Remove collected posts: ?source=reddit removes one source, no param removes all. Clears derived analysis. */
export const DELETE = handle(async (req: Request, ctx: RouteContext<"/api/studies/[id]/posts">) => {
  const { id } = await ctx.params;
  const source = new URL(req.url).searchParams.get("source");
  const s = await updateStudy(id, (s) => {
    const before = s.posts.length;
    s.posts = source ? s.posts.filter((p) => p.source !== source) : [];
    const ids = new Set(s.posts.map((p) => p.id));
    s.classifications = s.classifications.filter((c) => ids.has(c.postId));
    s.insights = [];
    log(s, "clean", `Removed ${before - s.posts.length} posts${source ? ` from ${source}` : ""}; insights cleared`);
  });
  return Response.json(s);
});
