import { getStudy, log, updateStudy } from "@/lib/store";
import { classifyPosts, synthesize, RELEVANCE_MIN } from "@/lib/agent";
import { TEXT_MODEL } from "@/lib/llm";
import { handle } from "@/lib/http";

export const maxDuration = 800;
const MAX_CLASSIFY = Number(process.env.MAX_CLASSIFY ?? 400);

/** Classify any unclassified posts, then synthesize scored insights. Body: { synthesizeOnly?: boolean } */
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/studies/[id]/analyze">) => {
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  let s = await getStudy(id);
  if (!s.posts.length) throw new Error("Collect or upload some feedback first.");

  if (!body.synthesizeOnly) {
    const done = new Set(s.classifications.map((c) => c.postId));
    const todo = s.posts.filter((p) => !done.has(p.id)).slice(0, MAX_CLASSIFY);
    if (todo.length) {
      const t0 = Date.now();
      const cls = await classifyPosts(s, todo);
      s = await updateStudy(id, (st) => {
        st.classifications.push(...cls);
        const rel = cls.filter((c) => c.relevance >= RELEVANCE_MIN && c.kind !== "other").length;
        const q = cls.filter((c) => c.quoteVerified).length;
        log(st, "classify", `Classified ${cls.length} posts with ${TEXT_MODEL} in ${Math.round((Date.now() - t0) / 1000)}s: ${rel} relevant, ${q} verbatim quotes verified`,
          cls.length < todo.length ? `${todo.length - cls.length} posts were skipped by the model and stay unclassified.` : undefined);
      });
    }
  }

  const insights = await synthesize(s);
  s = await updateStudy(id, (st) => {
    st.insights = insights;
    log(st, "synthesize", `Synthesized ${insights.length} insights; top: ${insights[0]?.title ?? "none"}`,
      insights.map((i) => `${i.id} ${i.title}: score ${i.score}, ${i.distinctAuthors} authors, ${i.confidence}. ${i.reasoning}`).join("\n"));
  });
  return Response.json(s);
});
