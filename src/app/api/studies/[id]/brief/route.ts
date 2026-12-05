import { getStudy, log, updateStudy } from "@/lib/store";
import { draftBrief } from "@/lib/agent";
import { handle } from "@/lib/http";

export const maxDuration = 300;

/** Draft (or redraft) the research brief from the problem statement. */
export const POST = handle(async (_req: Request, ctx: RouteContext<"/api/studies/[id]/brief">) => {
  const { id } = await ctx.params;
  const current = await getStudy(id);
  const draft = await draftBrief(current.brief.problemStatement, current.brief.context);
  const s = await updateStudy(id, (s) => {
    Object.assign(s.brief, draft, { approved: false });
    log(s, "brief", `Drafted brief: ${draft.researchQuestions.length} questions, ${draft.searchQueries.length} queries, ${draft.subreddits.length} subreddits`);
  });
  return Response.json(s);
});
