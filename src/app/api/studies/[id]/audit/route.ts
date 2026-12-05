import { getStudy, log, newId, saveImage, updateStudy } from "@/lib/store";
import { auditImage } from "@/lib/agent";
import { VISION_MODEL } from "@/lib/llm";
import { handle } from "@/lib/http";

export const maxDuration = 300;
const MAX_BYTES = 8 * 1024 * 1024;

/** Multipart form with `image` (PNG/JPEG/WebP). Runs a research-grounded UI/UX audit. */
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/studies/[id]/audit">) => {
  const { id } = await ctx.params;
  const form = await req.formData();
  const file = form.get("image");
  if (!(file instanceof File) || !file.size) throw new Error("Choose an image to audit.");
  if (file.size > MAX_BYTES) throw new Error("Image is larger than 8 MB");
  const bytes = Buffer.from(await file.arrayBuffer());
  const imageFile = await saveImage(id, file.type, bytes);
  const name = (String(form.get("name") ?? "") || file.name || "Screen").slice(0, 80);
  const draft = await auditImage(await getStudy(id), bytes.toString("base64"), name);
  const s = await updateStudy(id, (s) => {
    s.audits.unshift({ ...draft, id: newId(), imageFile, imageName: name, model: VISION_MODEL, createdAt: new Date().toISOString() });
    const crit = draft.findings.filter((f) => f.severity >= 3).length;
    const missing = draft.coverage.filter((c) => c.status === "missing").length;
    log(s, "audit", `Audited "${name}" with ${VISION_MODEL}: ${draft.findings.length} findings (${crit} major or blocker), ${missing} research insights not addressed`);
  });
  return Response.json(s);
});

export const DELETE = handle(async (req: Request, ctx: RouteContext<"/api/studies/[id]/audit">) => {
  const { id } = await ctx.params;
  const auditId = new URL(req.url).searchParams.get("auditId");
  const s = await updateStudy(id, (s) => {
    s.audits = s.audits.filter((a) => a.id !== auditId);
  });
  return Response.json(s);
});
