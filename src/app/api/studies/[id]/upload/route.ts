import { log, updateStudy } from "@/lib/store";
import { mergePosts, parseUpload } from "@/lib/ingest";
import { SOURCES, SOURCE_LABELS, type Source } from "@/lib/types";
import { handle } from "@/lib/http";

const MAX_BYTES = 5 * 1024 * 1024;

/** Multipart form: source, channel?, and either file (.csv/.json/.jsonl/.txt) or text (pasted posts). */
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/studies/[id]/upload">) => {
  const { id } = await ctx.params;
  const form = await req.formData();
  const source = String(form.get("source") ?? "other") as Source;
  if (!SOURCES.includes(source)) throw new Error("Unknown source");
  const channel = String(form.get("channel") ?? "").trim() || undefined;
  const file = form.get("file");
  let content = String(form.get("text") ?? "");
  let kind: "csv" | "json" | "text" = "text";
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_BYTES) throw new Error("File is larger than 5 MB");
    content = await file.text();
    const name = file.name.toLowerCase();
    kind = name.endsWith(".csv") ? "csv" : /\.(json|jsonl|ndjson)$/.test(name) ? "json" : "text";
  }
  if (!content.trim()) throw new Error("Nothing to import: choose a file or paste some text.");
  const posts = parseUpload(content, kind, source, channel);
  if (!posts.length) throw new Error("No usable posts found. CSV/JSON needs a column such as text, full_text, body, selftext, message or title; posts under 15 characters are skipped.");
  let added = 0, duplicates = 0;
  const s = await updateStudy(id, (s) => {
    const r = mergePosts(s.posts, posts);
    s.posts = r.posts;
    added = r.added;
    duplicates = r.duplicates;
    log(s, "collect", `${SOURCE_LABELS[source]} upload${channel ? ` (${channel})` : ""}: ${added} new, ${duplicates} duplicates skipped`);
  });
  return Response.json({ study: s, added, duplicates });
});
