import {
  AuditSchema,
  BriefSchema,
  ClassificationBatchSchema,
  KitSchema,
  ThemeSchema,
  SOURCE_LABELS,
  isEvidence,
  type AuditDraft,
  type BriefDraft,
  type Classification,
  type Insight,
  type Post,
  type ResearchKit,
  type Study,
} from "./types";
import { chatJSON, LLM_CONCURRENCY, pool, VISION_MODEL } from "./llm";
import { quoteInSource, truncate } from "./text";

export const RESEARCHER =
  "You are a senior product researcher. You are rigorous, neutral and evidence-led: you never invent users, quotes or numbers, and you say when evidence is thin.";

export function briefContext(s: Study) {
  const b = s.brief;
  return [
    `Problem statement: ${b.problemStatement}`,
    b.context ? `Context: ${b.context}` : "",
    b.targetUsers ? `Target users: ${b.targetUsers}` : "",
    b.researchQuestions.length ? `Research questions:\n- ${b.researchQuestions.join("\n- ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

// ---------------- 1. Research brief ----------------

export async function draftBrief(problemStatement: string, context: string): Promise<BriefDraft> {
  const b = await chatJSON(BriefSchema, {
    system: RESEARCHER,
    user: `Turn this problem into a research brief for secondary research on Reddit and other user communities.

Problem statement: ${problemStatement}
Context: ${context || "(none given)"}

Write research questions a PM must answer before investing, falsifiable hypotheses, short search queries phrased the way real users talk about the problem in the first person, the way "my app keeps crashing" differs from the topic label "app stability" (topic labels mostly find marketers and advice accounts). Every query must contain the problem's core noun (the thing itself, not a generic verb like chasing or waiting): in two live studies, phrases with it yielded about 10 times more real user posts than generic phrases, which matched unrelated essays and news, and subreddits where these users actually discuss it.`,
  });
  return {
    targetUsers: b.targetUsers,
    researchQuestions: b.researchQuestions.slice(0, 8),
    hypotheses: b.hypotheses.slice(0, 6),
    searchQueries: b.searchQueries.slice(0, 10),
    subreddits: [...new Set(b.subreddits.map((r) => r.trim().replace(/^\/?r\//i, "")).filter(Boolean))].slice(0, 8),
  };
}

// ---------------- 2. Classify each post ----------------

function postBlock(p: Post) {
  const where = [SOURCE_LABELS[p.source], p.channel].filter(Boolean).join(", ");
  return `[id=${p.id}] (${where})${p.title ? `\nTitle: ${p.title}` : ""}\nText: ${truncate(p.text, 1500)}`;
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(n) ? n : lo));

const BATCH = Math.max(1, Number(process.env.CLASSIFY_BATCH ?? 10));

/**
 * Classify posts in batches. Each finished batch is handed to `onBatch` straight away so it can be
 * saved; a failed batch is reported and skipped instead of discarding the others.
 */
export async function classifyPosts(
  s: Study,
  posts: Post[],
  onBatch: (cls: Classification[]) => Promise<void>,
): Promise<{ classified: number; failed: number; errors: string[] }> {
  const batches: Post[][] = [];
  for (let i = 0; i < posts.length; i += BATCH) batches.push(posts.slice(i, i + BATCH));
  let classified = 0;
  let failed = 0;
  const errors: string[] = [];
  await pool(batches, LLM_CONCURRENCY, async (batch) => {
    try {
      const out = await chatJSON(ClassificationBatchSchema, {
        system: RESEARCHER,
        user: `${briefContext(s)}

Classify each post below for this research. Return one item per post, using its exact id.
- kind: pain (a problem they have), workaround (how they themselves cope today), feature_request, willingness_to_pay (mentions paying, prices, budgets), competitor_mention (names a product), praise, promotional, or other.
- promotional: the author is talking TO these users instead of speaking AS one. That covers selling or advertising (tools, courses, services, free samples, "DM me", "link in bio", calls to action, a thread that ends in a pitch), and also advice content written for an audience: tips, how-to lists, "N templates", ready-made scripts, listicles, and business commentary from a vendor or consultant. Use it even when the topic is exactly on-point. Ask: is the author describing something that happened to them or that they do? If not, it is promotional. Watch for two disguises: a question hook followed by steps or scripts ("Client hasn't paid? Three messages, in order: …") is advice, so promotional; and an announcement of a product or feature someone built is promotional, not feature_request (feature_request is a user asking for something). A user who names a product they use is competitor_mention, and a user describing their own coping method is workaround.
- quote: copy one sentence EXACTLY as written in the post. Do not paraphrase, fix typos or merge sentences. Use "" if nothing is worth quoting.

${batch.map(postBlock).join("\n\n")}`,
      });
      const byId = new Map(batch.map((p) => [p.id, p]));
      const seen = new Set<string>();
      const cls = out.items
        .filter((it) => byId.has(it.postId) && !seen.has(it.postId) && seen.add(it.postId))
        .map((it): Classification => {
          const p = byId.get(it.postId)!;
          const verified = it.quote ? quoteInSource(it.quote, `${p.title ?? ""}\n${p.text}`) : false;
          return {
            postId: it.postId,
            // Small models sometimes answer on another scale (e.g. 0-10); clamp rather than reject.
            relevance: clamp(it.relevance > 1 ? it.relevance / 10 : it.relevance, 0, 1),
            kind: it.kind,
            intensity: clamp(Math.round(it.intensity), 1, 3) as 1 | 2 | 3,
            summary: it.summary,
            quote: verified ? it.quote.trim() : "",
            quoteVerified: verified,
          };
        });
      await onBatch(cls);
      classified += cls.length;
    } catch (e) {
      failed += batch.length;
      errors.push((e as Error).message);
    }
  });
  return { classified, failed, errors };
}

// ---------------- 3. Synthesize themes into scored insights ----------------

export { RELEVANCE_MIN } from "./types";
const DAY = 86_400_000;

export function scoreInsight(
  base: { title: string; statement: string; kind: Insight["kind"]; reasoning: string; evidencePostIds: string[] },
  id: string,
  posts: Map<string, Post>,
  cls: Map<string, Classification>,
  now = Date.now(),
): Insight {
  const ev = base.evidencePostIds.filter((pid) => posts.has(pid));
  const evPosts = ev.map((pid) => posts.get(pid)!);
  const authors = new Set(evPosts.map((p) => p.authorHash));
  const sources = [...new Set(evPosts.map((p) => p.source))];
  const channels = new Set(evPosts.map((p) => p.channel ?? p.source));
  const intensities = ev.map((pid) => cls.get(pid)?.intensity ?? 1);
  const avgIntensity = intensities.reduce((a, b) => a + b, 0) / Math.max(1, intensities.length);
  const recency =
    evPosts.reduce((a, p) => a + (p.createdAt ? Math.exp(-(now - Date.parse(p.createdAt)) / (365 * DAY)) : 0.5), 0) /
    Math.max(1, evPosts.length);
  // Score = distinct authors x average intensity x recency weight (old evidence counts half).
  const score = authors.size * avgIntensity * (0.5 + 0.5 * recency);
  let confidence: Insight["confidence"] = authors.size >= 8 ? "high" : authors.size >= 4 ? "medium" : "low";
  if (confidence === "high" && channels.size < 2) confidence = "medium"; // one community is one echo chamber
  const quotes = ev
    .map((pid) => cls.get(pid))
    .filter((c): c is Classification => Boolean(c?.quoteVerified))
    .sort((a, b) => b.intensity - a.intensity)
    .slice(0, 3)
    .map((c) => ({ postId: c.postId, text: c.quote }));
  return {
    id,
    title: base.title,
    statement: base.statement,
    kind: base.kind,
    reasoning: base.reasoning,
    evidencePostIds: ev,
    quotes,
    distinctAuthors: authors.size,
    postCount: ev.length,
    sources,
    avgIntensity: Math.round(avgIntensity * 10) / 10,
    recency: Math.round(recency * 100) / 100,
    score: Math.round(score * 10) / 10,
    confidence,
  };
}

export async function synthesize(s: Study): Promise<Insight[]> {
  const posts = new Map(s.posts.map((p) => [p.id, p]));
  const cls = new Map(s.classifications.map((c) => [c.postId, c]));
  const relevant = s.classifications
    .filter((c) => isEvidence(c) && posts.has(c.postId))
    .sort((a, b) => b.intensity - a.intensity || b.relevance - a.relevance)
    .slice(0, 400);
  if (relevant.length < 3) throw new Error("Fewer than 3 relevant posts. Collect more data or widen the search before synthesizing.");

  const lines = relevant.map((c) => `${c.postId} | ${c.kind} | intensity ${c.intensity} | ${c.summary}`);
  const out = await chatJSON(ThemeSchema, {
    system: RESEARCHER,
    user: `${briefContext(s)}

Below are ${relevant.length} classified pieces of user feedback (id | kind | intensity | summary).
Group them into 4 to 10 themes that answer the research questions. Rules:
- Every theme must cite the ids of the posts that support it. Only use ids from the list.
- A theme backed by one post is an anecdote, not a pattern: prefer themes with several posts.
- Keep pains, workarounds, requests and willingness-to-pay signals as separate themes when they differ.
- Statements must be specific and actionable, and must not overstate what the posts say.

${lines.join("\n")}`,
    timeoutMs: 300_000,
  });

  return out.themes
    .map((t, i) => scoreInsight(t, `I${i + 1}`, posts, cls))
    .filter((ins) => ins.postCount > 0)
    .sort((a, b) => b.score - a.score)
    .map((ins, i) => ({ ...ins, id: `I${i + 1}` }));
}

// ---------------- 4. Primary research kit ----------------

export function insightLines(insights: Insight[], n = 10) {
  return insights
    .slice(0, n)
    .map((i) => `${i.id} [${i.kind}, ${i.distinctAuthors} authors, ${i.confidence} confidence]: ${i.title}. ${i.statement}`)
    .join("\n");
}

export async function buildKit(s: Study): Promise<ResearchKit> {
  const k = await chatJSON(KitSchema, {
    system: RESEARCHER,
    user: `${briefContext(s)}

Secondary research found these insights:
${s.insights.length ? insightLines(s.insights) : "(none yet: design the kit from the brief alone)"}

Design primary research to fill what this evidence cannot tell us (how often the problem happens, how much it costs, what people already pay, who decides).
- Interview guide: follow The Mom Test. Ask about past behaviour and specific recent events, never "would you use…" or leading questions.
- Screener: questions that qualify the right participants and screen out the wrong ones.
- Survey: quantify the top themes. For open questions use an empty options list.`,
  });
  return {
    gaps: k.gaps.slice(0, 8),
    interviewGuide: k.interviewGuide.slice(0, 6).map((sec) => ({ ...sec, questions: sec.questions.slice(0, 6) })),
    screener: k.screener.slice(0, 8),
    survey: k.survey.slice(0, 12),
  };
}

// ---------------- 5. Vision UI/UX audit ----------------

export async function auditImage(s: Study, imageBase64: string, imageName: string): Promise<AuditDraft> {
  const top = s.insights.slice(0, 10);
  const draft = await chatJSON(AuditSchema, {
    model: VISION_MODEL,
    system:
      "You are a senior UX researcher auditing a wireframe or mockup. You judge the design against user research evidence and Nielsen's usability heuristics. Only describe what is visible in the image.",
    user: `${briefContext(s)}

Research insights (id: finding):
${top.length ? insightLines(top) : "(no research insights yet: audit on heuristics only and return an empty coverage list)"}

Audit the attached screen "${imageName}".
1. Summarize the screen and list its main components.
2. Findings: usability problems, each tied to a heuristic, with a severity (1 cosmetic to 4 blocks the task), where it is, and a concrete fix. Where a finding relates to a research insight, cite its id in evidenceInsightIds.
3. Coverage: for each research insight listed above, say whether this screen addresses it, partially addresses it, or misses it, with a one-line reason.`,
    images: [imageBase64],
    timeoutMs: 300_000,
  });
  const ids = new Set(top.map((i) => i.id));
  return {
    ...draft,
    components: draft.components.slice(0, 20),
    findings: draft.findings.slice(0, 15)
      .map((f) => ({ ...f, severity: clamp(Math.round(f.severity), 1, 4), evidenceInsightIds: f.evidenceInsightIds.filter((id) => ids.has(id)) }))
      .sort((a, b) => b.severity - a.severity),
    coverage: draft.coverage.filter((c) => ids.has(c.insightId)),
  };
}
