import { connection } from "next/server";
import { OLLAMA_HOST, TEXT_MODEL, VISION_MODEL, probe } from "@/lib/llm";
import { redditConfigured } from "@/lib/reddit";
import { X_PRICE_PER_POST, xConfigured } from "@/lib/x";

export async function GET(req: Request) {
  await connection();
  const doProbe = new URL(req.url).searchParams.get("probe") === "1";
  const base = {
    ollamaHost: OLLAMA_HOST,
    textModel: TEXT_MODEL,
    visionModel: VISION_MODEL,
    ollamaKeyInEnv: Boolean(process.env.OLLAMA_API_KEY),
    redditConfigured: redditConfigured(),
    xConfigured: xConfigured(),
    xPricePerPost: X_PRICE_PER_POST,
  };
  if (!doProbe) return Response.json(base);
  const [text, vision] = await Promise.all([probe(TEXT_MODEL), probe(VISION_MODEL)]);
  return Response.json({ ...base, text, vision });
}
