import { KIND_LABELS, SOURCE_LABELS, type Study } from "./types";
import { reportFacts, VERDICT_LABEL } from "./reportData";

const SEV = ["", "Cosmetic", "Minor", "Major", "Blocker"];
const cite = (ids: string[]) => (ids.length ? ` _[${ids.join(", ")}]_` : " _[uncited]_");
const cell = (t: string) => t.replace(/\|/g, "\\|").replace(/\n/g, " ");
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "–");

/**
 * The final report as Markdown, in the same 12 sections as the report page.
 * Facts come from `reportFacts`; the narrative (if generated) from `s.synthesis`.
 */
export function toMarkdown(s: Study): string {
  const f = reportFacts(s);
  const syn = s.synthesis;
  const b = s.brief;
  const posts = new Map(s.posts.map((p) => [p.id, p]));
  const imp = new Map(syn?.implications.map((m) => [m.insightId, m]) ?? []);
  const L: string[] = [];
  const h2 = (n: number, t: string) => L.push(`## ${n}. ${t}`, "");

  L.push(`# ${s.title}`, "");
  if (f.synthetic) L.push("> **SYNTHETIC TEST DATA.** This report was produced from made-up feedback to demonstrate the pipeline. None of its findings describe real users.", "");
  if (syn) L.push(`**${syn.headline}**`, "");
  L.push(`_User research report · ${new Date().toISOString().slice(0, 10)}${syn ? ` · narrative by ${syn.model}` : ""} · all numbers computed from stored data._`, "");

  h2(1, "Executive summary");
  L.push(`| Posts collected | Relevant | Distinct people | Insights | Quotes verified |`, `|---|---|---|---|---|`);
  L.push(`| ${f.posts} | ${f.relevant} | ${f.distinctAuthors} | ${s.insights.length} | ${pct(f.verifiedQuotes, f.relevant)} |`, "");
  if (syn) {
    L.push(syn.executiveSummary, "", "**Key takeaways**", "");
    syn.keyTakeaways.forEach((t, i) => L.push(`${i + 1}. ${t.text}${cite(t.insightIds)}`));
    L.push("", `**Recommendation: ${syn.recommendation.decision}**`, "", syn.recommendation.rationale, "", "Next steps, in priority order:", "");
    syn.recommendation.nextSteps.forEach((x, i) => L.push(`${i + 1}. ${x}`));
    L.push("");
  } else L.push("_Narrative not generated yet._", "");

  h2(2, "Objectives");
  L.push(`**Problem statement:** ${b.problemStatement}`, "");
  if (b.context) L.push(`**Context:** ${b.context}`, "");
  if (b.targetUsers) L.push(`**Target users:** ${b.targetUsers}`, "");

  h2(3, "Research questions answered");
  if (syn) syn.questionAnswers.forEach((q, i) => L.push(`**Q${i + 1}. ${q.question}** _(${q.confidence} confidence)_`, "", `${q.answer}${cite(q.insightIds)}`, ""));
  else L.push(...b.researchQuestions.map((q) => `- ${q}`), "");

  h2(4, "Hypothesis scorecard");
  if (syn) {
    L.push("| Hypothesis | Verdict | Why |", "|---|---|---|");
    syn.hypotheses.forEach((h, i) => L.push(`| H${i + 1}. ${cell(h.hypothesis)} | **${VERDICT_LABEL[h.verdict]}** | ${cell(h.rationale)}${cite(h.insightIds)} |`));
    L.push("");
  } else L.push(...b.hypotheses.map((h) => `- ${h}`), "");

  h2(5, "Method and sample");
  L.push(`- **Funnel:** ${f.posts} collected → ${f.classified} classified → ${f.relevant} relevant → ${f.verifiedQuotes} with a verified quote.`);
  L.push(`- **Sources:** ${f.bySource.map((x) => `${x.label} ${x.posts}`).join(", ") || "none"}.`);
  if (f.signal.length)
    L.push(`- **User voice by source:** ${f.signal.map((r) => `${r.label} ${r.evidence} of ${r.classified} classified (${Math.round((r.evidence / Math.max(1, r.classified)) * 100)}%)${r.promotional ? `, ${r.promotional} promotional excluded` : ""}`).join("; ")}.`);
  const yl = f.yields.filter((y) => y.classified >= 3);
  if (yl.length > 1) {
    L.push("", "**Yield by search phrase or community** (share of classified posts that became evidence)", "", "| Phrase / community | Classified | Evidence | Yield | Promotional |", "|---|---:|---:|---:|---:|");
    for (const y of yl.slice(0, 12)) L.push(`| ${y.channel.replace(/\|/g, "\\|")} | ${y.classified} | ${y.evidence} | ${Math.round((y.evidence / y.classified) * 100)}% | ${y.promotional} |`);
    L.push("");
  }
  L.push(`- **Communities:** ${f.topChannels.map((c) => `${c.channel} (${c.posts})`).join(", ") || "none"}.`);
  if (f.dateRange) L.push(`- **Dates:** ${f.dateRange.from} to ${f.dateRange.to}.`);
  L.push("- **Score** = distinct people × average intensity (1–3) × recency weight (0.5–1).");
  L.push(`- **Confidence:** high = 8+ people across 2+ communities; medium = 4+; otherwise low. This study: ${f.confidence.high} high, ${f.confidence.medium} medium, ${f.confidence.low} low.`);
  L.push("- Every quote was checked word for word against the stored post. Author handles are stored only as one-way hashes.", "");

  h2(6, "Detailed insights");
  for (const i of s.insights) {
    L.push(`### ${i.id}. ${i.title}`, "", i.statement, "");
    L.push(`_${KIND_LABELS[i.kind]} · score ${i.score} · ${i.distinctAuthors} people · ${i.postCount} posts · intensity ${i.avgIntensity}/3 · ${i.confidence} confidence · ${i.sources.map((x) => SOURCE_LABELS[x]).join(", ")}_`, "");
    for (const q of i.quotes) {
      const p = posts.get(q.postId);
      L.push(`> "${q.text}" — ${p?.url ? `[${p.channel ?? "source"}](${p.url})` : (p?.channel ?? (p ? SOURCE_LABELS[p.source] : ""))}`, "");
    }
    L.push(`**Why this is a pattern:** ${i.reasoning}`, "");
    const m = imp.get(i.id);
    if (m) L.push(`**So what:** ${m.soWhat}`, "", `**Next step:** ${m.nextStep}`, "");
  }

  h2(7, "Opportunity map");
  L.push("Breadth (distinct people) against depth (average intensity). Prioritize common and severe; interview on severe but rare.", "");
  L.push("| Insight | People | Intensity | Posts | Confidence | Quadrant |", "|---|---|---|---|---|---|");
  const maxX = Math.max(4, ...s.insights.map((i) => i.distinctAuthors)) + 1;
  for (const i of s.insights) {
    const wide = i.distinctAuthors >= maxX / 2;
    const deep = i.avgIntensity >= 2;
    const q = wide && deep ? "Prioritize" : deep ? "Investigate" : wide ? "Monitor" : "Park";
    L.push(`| ${i.id} ${cell(i.title)} | ${i.distinctAuthors} | ${i.avgIntensity} | ${i.postCount} | ${i.confidence} | ${q} |`);
  }
  L.push("");

  h2(8, "Jobs to be done");
  if (syn?.jobsToBeDone.length) L.push(...syn.jobsToBeDone.map((j) => `- ${j.statement}${cite(j.insightIds)}`), "");
  else L.push("_Not generated yet._", "");

  h2(9, "UI/UX audit");
  if (!s.audits.length) L.push("_No screens audited._", "");
  for (const a of s.audits) {
    L.push(`### ${a.imageName}`, "", a.screenSummary, "");
    if (a.findings.length) {
      L.push("| Severity | Finding | Heuristic | Where | Fix | Evidence |", "|---|---|---|---|---|---|");
      for (const x of a.findings)
        L.push(`| ${SEV[x.severity]} | **${cell(x.title)}**: ${cell(x.issue)} | ${x.heuristic} | ${cell(x.location)} | ${cell(x.recommendation)} | ${x.evidenceInsightIds.join(", ") || "heuristic"} |`);
      L.push("");
    }
  }
  if (s.audits.length && s.insights.length) {
    L.push("**Research coverage: insight × screen**", "", `| Insight | ${s.audits.map((a) => cell(a.imageName)).join(" | ")} |`, `|---|${s.audits.map(() => "---").join("|")}|`);
    f.coverage.forEach((c) => L.push(`| ${c.insightId} | ${c.byAudit.map((x) => x ?? "not rated").join(" | ")} |`));
    L.push("");
  }

  h2(10, "Primary research plan");
  if (s.kit) {
    L.push("**Open questions the data can't answer yet**", "", ...s.kit.gaps.map((g) => `- ${g}`), "");
    L.push("### Interview guide", "");
    s.kit.interviewGuide.forEach((sec) => L.push(`**${sec.section}**`, "", ...sec.questions.map((q) => `1. ${q}`), ""));
    L.push("### Screener", "", ...s.kit.screener.map((q) => `1. ${q}`), "");
    L.push("### Survey", "");
    s.kit.survey.forEach((q) => L.push(`1. ${q.question} _(${q.type.replace(/_/g, " ")})_${q.options.length ? ": " + q.options.join(" / ") : ""}`));
    L.push("");
  } else L.push("_No primary research kit generated yet._", "");

  h2(11, "Limitations");
  L.push("**Detected from the data**", "", ...(f.autoLimitations.length ? f.autoLimitations.map((x) => `- ${x}`) : ["- None detected."]), "");
  if (syn?.limitations.length) L.push("**Noted by the analyst model**", "", ...syn.limitations.map((x) => `- ${x}`), "");

  h2(12, "Appendix: evidence and reasoning log");
  L.push(`### A. Evidence table (${f.evidence.length} relevant posts)`, "", "| Insight | Kind | Int. | Summary | Verified quote | Where |", "|---|---|---|---|---|---|");
  for (const { post, cls, insightIds } of f.evidence) {
    const where = post.url ? `[${post.channel ?? "link"}](${post.url})` : (post.channel ?? SOURCE_LABELS[post.source]);
    L.push(`| ${insightIds.join(", ") || "–"} | ${KIND_LABELS[cls.kind]} | ${cls.intensity} | ${cell(cls.summary)} | ${cls.quoteVerified ? `"${cell(cls.quote)}"` : "–"} | ${cell(where)} |`);
  }
  L.push("", "### B. Reasoning log", "", ...s.log.map((e) => `- ${e.at.slice(0, 16).replace("T", " ")} · ${e.stage}: ${e.summary}`), "");
  return L.join("\n");
}
