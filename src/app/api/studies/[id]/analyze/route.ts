import { getStudy, log, updateStudy } from "@/lib/store";
import { classifyPosts, synthesize, RELEVANCE_MIN } from "@/lib/agent";
import { LLMError, TEXT_MODEL } from "@/lib/llm";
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
      let relevant = 0, quotes = 0;
      const r = await classifyPosts(s, todo, async (cls) => {
        relevant += cls.filter((c) => c.relevance >= RELEVANCE_MIN && c.kind !== "other").length;
        quotes += cls.filter((c) => c.quoteVerified).length;
        await updateStudy(id, (st) => {
          const have = new Set(st.classifications.map((c) => c.postId));
          st.classifications.push(...cls.filter((c) => !have.has(c.postId)));
        });
      });
      s = await updateStudy(id, (st) => {
        log(st, "classify", `Classified ${r.classified} posts with ${TEXT_MODEL} in ${Math.round((Date.now() - t0) / 1000)}s: ${relevant} relevant, ${quotes} verbatim quotes verified`,
          [r.classified + r.failed < todo.length ? `${todo.length - r.classified - r.failed} posts were skipped by the model and stay unclassified.` : "",
           r.failed ? `${r.failed} posts failed and stay unclassified (run again to retry): ${r.errors[0]}` : ""].filter(Boolean).join("\n") || undefined);
      });
      if (r.classified === 0 && r.failed) throw new LLMError(`Classification failed: ${r.errors[0]}`);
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
