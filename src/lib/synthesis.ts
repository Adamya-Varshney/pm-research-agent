import { SynthesisSchema, type Study, type SynthesisDraft } from "./types";
import { RESEARCHER, briefContext } from "./agent";
import { chatJSON } from "./llm";
import { SOURCE_LABELS } from "./types";

function insightDossier(s: Study) {
  const posts = new Map(s.posts.map((p) => [p.id, p]));
  return s.insights
    .map((i) => {
      const quotes = i.quotes.map((q) => `    "${q.text}" (${posts.get(q.postId)?.channel ?? ""})`).join("\n");
      return `${i.id} [${i.kind}; score ${i.score}; ${i.distinctAuthors} distinct authors; ${i.postCount} posts; intensity ${i.avgIntensity}/3; ${i.confidence} confidence; sources: ${i.sources.map((x) => SOURCE_LABELS[x]).join(", ")}]
  ${i.title}: ${i.statement}
  Reasoning: ${i.reasoning}${quotes ? `\n  Quotes:\n${quotes}` : ""}`;
    })
    .join("\n\n");
}

function auditDigest(s: Study) {
  if (!s.audits.length) return "(no screens audited)";
  return s.audits
    .map((a) => {
      const f = a.findings.map((x) => `  - severity ${x.severity}: ${x.title} (${x.evidenceInsightIds.join(", ") || "heuristic"})`).join("\n");
      const c = a.coverage.map((x) => `${x.insightId} ${x.status}`).join(", ");
      return `Screen "${a.imageName}": ${a.screenSummary}\n${f}\n  Coverage: ${c || "n/a"}`;
    })
    .join("\n");
}

/** Ask the model for the interpretive layer of the report, then hold it to the study's own facts. */
export async function generateSynthesis(s: Study): Promise<SynthesisDraft> {
  if (!s.insights.length) throw new Error("Run the analysis first: the report is built from scored insights.");
  const b = s.brief;
  const out = await chatJSON(SynthesisSchema, {
    system: RESEARCHER,
    user: `${briefContext(s)}

Hypotheses (judge each, in this order):
${b.hypotheses.map((h, i) => `${i + 1}. ${h}`).join("\n") || "(none)"}

Research questions (answer each, in this order):
${b.researchQuestions.map((q, i) => `${i + 1}. ${q}`).join("\n") || "(none)"}

Scored insights from the evidence:
${insightDossier(s)}

UI/UX audits:
${auditDigest(s)}

${s.kit ? `Open gaps the primary research plan targets:\n- ${s.kit.gaps.join("\n- ")}` : ""}

Write the interpretive part of a final research report for a product stakeholder.
- Cite insight ids for every claim. Never cite numbers, users or quotes that are not above.
- Calibrate: low-confidence insights cannot "support" a hypothesis on their own; say "insufficient_evidence" or "partially_supported" when that is the honest answer.
- The headline and key takeaways may rest only on medium- or high-confidence insights. If every insight is low confidence, the headline must say the evidence is preliminary. Never call a need "clear" or "strong" on the strength of one or two people.
- Be explicit about what the evidence cannot tell us yet.
- Give one implication per insight (${s.insights.map((i) => i.id).join(", ")}).`,
    timeoutMs: 300_000,
  });

  const known = new Set(s.insights.map((i) => i.id));
  // Enforced in code, not only asked of the model: with no medium/high insight, the headline is labelled preliminary.
  const preliminary = !s.insights.some((i) => i.confidence !== "low");
  const keep = (list: string[]) => [...new Set(list.map((x) => x.trim()).filter((x) => known.has(x)))];
  // Align to the brief by position, and keep the brief's own wording.
  const align = <T extends { insightIds: string[] }>(items: T[], source: string[], key: keyof T) =>
    source.map((text, i) => {
      const it = items[i];
      return it ? { ...it, [key]: text, insightIds: keep(it.insightIds) } : null;
    });

  const questionAnswers = align(out.questionAnswers, b.researchQuestions, "question").map(
    (x, i) => x ?? { question: b.researchQuestions[i], answer: "Not answered by the model.", confidence: "low" as const, insightIds: [] },
  );
  const hypotheses = align(out.hypotheses, b.hypotheses, "hypothesis").map(
    (x, i) => x ?? { hypothesis: b.hypotheses[i], verdict: "insufficient_evidence" as const, rationale: "Not assessed by the model.", insightIds: [] },
  );
  const seen = new Set<string>();
  const implications = out.implications.filter((m) => known.has(m.insightId) && !seen.has(m.insightId) && seen.add(m.insightId));

  return {
    headline: preliminary && !/^preliminary/i.test(out.headline) ? `Preliminary: ${out.headline}` : out.headline,
    executiveSummary: out.executiveSummary,
    keyTakeaways: out.keyTakeaways.slice(0, 5).map((t) => ({ ...t, insightIds: keep(t.insightIds) })),
    questionAnswers,
    hypotheses,
    implications,
    jobsToBeDone: out.jobsToBeDone.slice(0, 5).map((j) => ({ ...j, insightIds: keep(j.insightIds) })),
    recommendation: { ...out.recommendation, nextSteps: out.recommendation.nextSteps.slice(0, 6) },
    limitations: out.limitations.slice(0, 6),
  };
}
