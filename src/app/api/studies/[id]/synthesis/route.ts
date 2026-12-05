import { getStudy, log, updateStudy } from "@/lib/store";
import { generateSynthesis } from "@/lib/synthesis";
import { TEXT_MODEL } from "@/lib/llm";
import { handle } from "@/lib/http";

export const maxDuration = 300;

/** Write the interpretive layer of the final report (summary, verdicts, answers, recommendation). */
export const POST = handle(async (_req: Request, ctx: RouteContext<"/api/studies/[id]/synthesis">) => {
  const { id } = await ctx.params;
  const draft = await generateSynthesis(await getStudy(id));
  const s = await updateStudy(id, (s) => {
    s.synthesis = { ...draft, generatedAt: new Date().toISOString(), model: TEXT_MODEL };
    const v = draft.hypotheses.map((h) => h.verdict.replace(/_/g, " ")).join(", ");
    log(s, "report", `Wrote report synthesis with ${TEXT_MODEL}: ${draft.questionAnswers.length} questions answered; hypotheses: ${v || "none"}`,
      `Headline: ${draft.headline}\nRecommendation: ${draft.recommendation.decision}`);
  });
  return Response.json(s);
});
