import { getStudy } from "@/lib/store";
import { toMarkdown } from "@/lib/report";
import { handle } from "@/lib/http";

export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/studies/[id]/report">) => {
  const { id } = await ctx.params;
  const s = await getStudy(id);
  const slug = s.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 50) || "study";
  return new Response(toMarkdown(s), {
    headers: { "Content-Type": "text/markdown; charset=utf-8", "Content-Disposition": `attachment; filename="${slug}.md"` },
  });
});
