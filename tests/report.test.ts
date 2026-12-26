import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Classification, Insight, Post, Study, SynthesisDraft } from "@/lib/types";

const chatJSON = vi.fn();
vi.mock("@/lib/llm", async (orig) => ({ ...(await orig<typeof import("@/lib/llm")>()), chatJSON: (...a: unknown[]) => chatJSON(...a) }));

const { reportFacts } = await import("@/lib/reportData");
const { generateSynthesis } = await import("@/lib/synthesis");
const { toMarkdown } = await import("@/lib/report");

const post = (id: string, author: string, channel: string, source: Post["source"] = "reddit"): Post => ({
  id, source, channel, authorHash: author, createdAt: "2026-06-01T00:00:00Z", text: `post ${id} text body here`, collectedAt: "2026-06-02T00:00:00Z",
});
const cls = (postId: string, relevance: number, kind: Classification["kind"] = "pain", verified = true): Classification => ({
  postId, relevance, kind, intensity: 2, summary: `summary ${postId}`, quote: verified ? `quote ${postId}` : "", quoteVerified: verified,
});
const insight = (id: string, ev: string[]): Insight => ({
  id, title: `Title ${id}`, statement: "s", kind: "pain", evidencePostIds: ev, quotes: [], distinctAuthors: ev.length, postCount: ev.length,
  sources: ["reddit"], avgIntensity: 2, recency: 1, score: 4, confidence: "low", reasoning: "r",
});

function study(over: Partial<Study> = {}): Study {
  return {
    id: "s1", title: "Test", createdAt: "", updatedAt: "",
    brief: { problemStatement: "P", context: "", targetUsers: "", researchQuestions: ["Q one?", "Q two?"], hypotheses: ["H one", "H two"], searchQueries: [], subreddits: [], approved: true },
    posts: [post("p1", "a", "r/x"), post("p2", "b", "r/x"), post("p3", "c", "r/x"), post("p4", "d", "r/x")],
    classifications: [cls("p1", 0.9), cls("p2", 0.8, "workaround", false), cls("p3", 0.2), cls("p4", 0.9, "other")],
    insights: [insight("I1", ["p1", "p2"])],
    audits: [], log: [],
    ...over,
  };
}

describe("report facts", () => {
  it("counts the funnel from stored data only", () => {
    const f = reportFacts(study());
    expect(f).toMatchObject({ posts: 4, classified: 4, relevant: 2, verifiedQuotes: 1, distinctAuthors: 2, synthetic: false });
    expect(f.evidence.map((e) => e.post.id)).toEqual(["p1", "p2"]);
    expect(f.evidence[0].insightIds).toEqual(["I1"]);
  });
  it("flags small samples, single communities, missing primary research and synthetic data", () => {
    const s = study();
    s.posts[0].channel = "SYNTHETIC test data";
    const lim = reportFacts(s).autoLimitations.join("\n");
    expect(lim).toMatch(/SYNTHETIC/);
    expect(lim).toMatch(/Small sample: 2/);
    expect(lim).toMatch(/No primary research/);
    expect(lim).toMatch(/1 relevant posts had no quote/);
  });
});

describe("report synthesis", () => {
  beforeEach(() => chatJSON.mockReset());
  const draft = (): SynthesisDraft => ({
    headline: "h", executiveSummary: "e",
    keyTakeaways: [{ text: "t1", insightIds: ["I1", "I9", " I1 "] }, { text: "t2", insightIds: [] }],
    questionAnswers: [{ question: "reworded by model", answer: "a", confidence: "low", insightIds: ["I1"] }],
    hypotheses: [{ hypothesis: "H one", verdict: "supported", rationale: "x", insightIds: ["I7"] }, { hypothesis: "H two", verdict: "not_supported", rationale: "y", insightIds: [] }, { hypothesis: "extra", verdict: "supported", rationale: "z", insightIds: [] }],
    implications: [{ insightId: "I1", soWhat: "a", nextStep: "b" }, { insightId: "I1", soWhat: "dup", nextStep: "dup" }, { insightId: "I5", soWhat: "c", nextStep: "d" }],
    jobsToBeDone: [{ statement: "When…", insightIds: ["I1"] }],
    recommendation: { decision: "d", rationale: "r", nextSteps: ["1", "2", "3", "4", "5", "6", "7"] },
    limitations: ["l"],
  });

  it("keeps only real citations and aligns answers to the brief's own wording", async () => {
    chatJSON.mockResolvedValue(draft());
    const out = await generateSynthesis(study());
    expect(out.keyTakeaways[0].insightIds).toEqual(["I1"]);
    expect(out.hypotheses[0].insightIds).toEqual([]);
    expect(out.questionAnswers.map((q) => q.question)).toEqual(["Q one?", "Q two?"]);
    expect(out.questionAnswers[1]).toMatchObject({ answer: "Not answered by the model.", confidence: "low" });
    expect(out.hypotheses).toHaveLength(2);
    expect(out.implications.map((m) => m.soWhat)).toEqual(["a"]);
    expect(out.recommendation.nextSteps).toHaveLength(6);
  });

  it("labels the headline preliminary when every insight is low confidence", async () => {
    chatJSON.mockResolvedValue({ ...draft(), headline: "Clear need for chasing tools" });
    expect((await generateSynthesis(study())).headline).toBe("Preliminary: Clear need for chasing tools");
    chatJSON.mockResolvedValue({ ...draft(), headline: "Clear need for chasing tools" });
    const strong = study({ insights: [{ ...insight("I1", ["p1", "p2"]), confidence: "medium" }] });
    expect((await generateSynthesis(strong)).headline).toBe("Clear need for chasing tools");
  });

  it("refuses to write a report before there are insights", async () => {
    await expect(generateSynthesis(study({ insights: [] }))).rejects.toThrow(/analysis first/);
    expect(chatJSON).not.toHaveBeenCalled();
  });

  it("renders all 12 sections in Markdown and marks uncited claims", async () => {
    chatJSON.mockResolvedValue(draft());
    const s = study();
    s.synthesis = { ...(await generateSynthesis(s)), generatedAt: "2026-12-05T00:00:00Z", model: "m" };
    const md = toMarkdown(s);
    for (let n = 1; n <= 12; n++) expect(md).toContain(`## ${n}. `);
    expect(md).toContain("t2 _[uncited]_");
    expect(md).toContain("**Not supported**");
  });
});
