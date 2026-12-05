import { getStudy, log, updateStudy } from "@/lib/store";
import { buildKit } from "@/lib/agent";
import { handle } from "@/lib/http";

export const maxDuration = 300;

export const POST = handle(async (_req: Request, ctx: RouteContext<"/api/studies/[id]/kit">) => {
  const { id } = await ctx.params;
  const kit = await buildKit(await getStudy(id));
  const s = await updateStudy(id, (s) => {
    s.kit = kit;
    log(s, "kit", `Built primary research kit: ${kit.gaps.length} gaps, ${kit.interviewGuide.reduce((a, x) => a + x.questions.length, 0)} interview questions, ${kit.survey.length} survey questions`);
  });
  return Response.json(s);
});
