import { readImage } from "@/lib/store";
import { handle } from "@/lib/http";

export const GET = handle(async (req: Request, ctx: RouteContext<"/api/studies/[id]/image">) => {
  const { id } = await ctx.params;
  const file = new URL(req.url).searchParams.get("file") ?? "";
  const { bytes, mime } = await readImage(id, file);
  return new Response(new Uint8Array(bytes), { headers: { "Content-Type": mime, "Cache-Control": "private, max-age=3600" } });
});
