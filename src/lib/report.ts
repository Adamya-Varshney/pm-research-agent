import { KIND_LABELS, SOURCE_LABELS, type Study } from "./types";

const SEV = ["", "Cosmetic", "Minor", "Major", "Blocker"];

/** Full study as Markdown: brief, method, insights with evidence, kit, audits and the reasoning log. */
export function toMarkdown(s: Study): string {
  const posts = new Map(s.posts.map((p) => [p.id, p]));
  const L: string[] = [];
  const b = s.brief;
  L.push(`# ${s.title}`, "", `_Generated ${new Date().toISOString().slice(0, 10)} by Research Agent._`, "");
  L.push("## Problem", "", b.problemStatement, "");
  if (b.context) L.push(`**Context:** ${b.context}`, "");
  if (b.targetUsers) L.push(`**Target users:** ${b.targetUsers}`, "");
  if (b.researchQuestions.length) L.push("**Research questions**", "", ...b.researchQuestions.map((q) => `- ${q}`), "");
  if (b.hypotheses.length) L.push("**Hypotheses**", "", ...b.hypotheses.map((q) => `- ${q}`), "");

  const bySource = new Map<string, number>();
  s.posts.forEach((p) => bySource.set(SOURCE_LABELS[p.source], (bySource.get(SOURCE_LABELS[p.source]) ?? 0) + 1));
  const relevant = s.classifications.filter((c) => c.relevance >= 0.5 && c.kind !== "other").length;
  L.push("## Method", "");
  L.push(`- ${s.posts.length} pieces of feedback collected (${[...bySource].map(([k, v]) => `${k}: ${v}`).join(", ") || "none"}).`);
  L.push(`- ${s.classifications.length} classified by a language model; ${relevant} judged relevant.`);
  L.push("- Insight score = distinct authors × average intensity (1–3) × recency weight. Confidence: high ≥ 8 authors across 2+ communities, medium ≥ 4, otherwise low.");
  L.push("- Every quote below was checked word-for-word against the stored source text. Author handles are stored only as one-way hashes.", "");

  if (s.insights.length) {
    L.push("## Insights", "");
    for (const i of s.insights) {
      L.push(`### ${i.id}. ${i.title}`, "");
      L.push(`${i.statement}`, "");
      L.push(`_${KIND_LABELS[i.kind]} · score ${i.score} · ${i.distinctAuthors} authors · ${i.postCount} posts · ${i.confidence} confidence · sources: ${i.sources.map((x) => SOURCE_LABELS[x]).join(", ")}_`, "");
      for (const q of i.quotes) {
        const p = posts.get(q.postId);
        L.push(`> "${q.text}"${p?.url ? ` — [source](${p.url})` : p ? ` — ${SOURCE_LABELS[p.source]}` : ""}`, "");
      }
      L.push(`**Reasoning:** ${i.reasoning}`, "");
    }
  }

  if (s.kit) {
    L.push("## Primary research kit", "", "**Open questions the data can't answer yet**", "", ...s.kit.gaps.map((g) => `- ${g}`), "");
    L.push("### Interview guide", "");
    s.kit.interviewGuide.forEach((sec) => L.push(`**${sec.section}**`, "", ...sec.questions.map((q) => `1. ${q}`), ""));
    L.push("### Screener", "", ...s.kit.screener.map((q) => `1. ${q}`), "");
    L.push("### Survey", "");
    s.kit.survey.forEach((q) => L.push(`1. ${q.question} _(${q.type.replace(/_/g, " ")})_${q.options.length ? ": " + q.options.join(" / ") : ""}`));
    L.push("");
  }

  for (const a of s.audits) {
    L.push(`## UI/UX audit: ${a.imageName}`, "", a.screenSummary, "");
    if (a.findings.length) {
      L.push("| Severity | Finding | Heuristic | Where | Fix | Evidence |", "|---|---|---|---|---|---|");
      for (const f of a.findings)
        L.push(`| ${SEV[f.severity]} | **${f.title}**: ${f.issue} | ${f.heuristic} | ${f.location} | ${f.recommendation} | ${f.evidenceInsightIds.join(", ") || "heuristic"} |`);
      L.push("");
    }
    if (a.coverage.length) {
      L.push("**Research coverage**", "", ...a.coverage.map((c) => `- ${c.insightId}: ${c.status}. ${c.note}`), "");
    }
  }

  if (s.log.length) {
    L.push("## Reasoning log", "", ...s.log.map((e) => `- ${e.at.slice(0, 16).replace("T", " ")} · ${e.stage}: ${e.summary}`), "");
  }
  return L.join("\n");
}
