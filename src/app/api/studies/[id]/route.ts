import { deleteStudy, getStudy, updateStudy } from "@/lib/store";
import { handle } from "@/lib/http";

type Ctx = RouteContext<"/api/studies/[id]">;

export const GET = handle(async (_req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  return Response.json(await getStudy(id));
});

const LIST_FIELDS = ["researchQuestions", "hypotheses", "searchQueries", "subreddits"] as const;

/** Edit the title or brief. Body: { title?, brief?: Partial<Brief> } */
export const PATCH = handle(async (req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const body = await req.json();
  const s = await updateStudy(id, (s) => {
    if (typeof body.title === "string" && body.title.trim()) s.title = body.title.trim().slice(0, 120);
    const b = body.brief ?? {};
    for (const k of ["problemStatement", "context", "targetUsers"] as const)
      if (typeof b[k] === "string") s.brief[k] = b[k];
    for (const k of LIST_FIELDS)
      if (Array.isArray(b[k])) s.brief[k] = b[k].map(String).map((x: string) => x.trim()).filter(Boolean);
    if (typeof b.approved === "boolean") s.brief.approved = b.approved;
  });
  return Response.json(s);
});

export const DELETE = handle(async (_req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  await deleteStudy(id);
  return new Response(null, { status: 204 });
});
