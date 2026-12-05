import { connection } from "next/server";
import { createStudy, listStudies } from "@/lib/store";
import { handle } from "@/lib/http";

export const GET = handle(async () => {
  await connection();
  return Response.json(await listStudies());
});

export const POST = handle(async (req: Request) => {
  const { title, problemStatement, context } = await req.json();
  if (!problemStatement || String(problemStatement).trim().length < 20)
    throw new Error("Describe the problem in at least a sentence (20+ characters).");
  const study = await createStudy(
    String(title || problemStatement).trim().slice(0, 120),
    String(problemStatement).trim(),
    String(context ?? "").trim(),
  );
  return Response.json(study, { status: 201 });
});
