import { describe, expect, it } from "vitest";
import { isEvidence, type Classification, type Post } from "@/lib/types";
import { reportFacts, signalBySource, yieldByChannel } from "@/lib/reportData";

const post = (id: string, source: Post["source"]): Post => ({
  id, source, channel: `${source} search`, authorHash: id, createdAt: "2026-12-20T00:00:00Z", text: `text ${id}`, collectedAt: "2026-12-21T00:00:00Z",
});
const cls = (postId: string, kind: Classification["kind"], relevance = 0.9): Classification => ({
  postId, kind, relevance, intensity: 2, summary: "s", quote: "q", quoteVerified: true,
});

describe("evidence rule", () => {
  it("never counts promotional or off-topic posts, however relevant", () => {
    expect(isEvidence(cls("a", "pain"))).toBe(true);
    expect(isEvidence(cls("a", "promotional", 1))).toBe(false);
    expect(isEvidence(cls("a", "other", 1))).toBe(false);
    expect(isEvidence(cls("a", "pain", 0.4))).toBe(false);
  });

  it("reports the user-voice share per source and flags a promo-heavy source", () => {
    // Mirrors the live test: 10 X posts, 8 promotional, 2 real; plus 3 Reddit posts, all real.
    const posts = [...Array.from({ length: 10 }, (_, i) => post(`x${i}`, "x")), post("r1", "reddit"), post("r2", "reddit"), post("r3", "reddit")];
    const classifications = [
      ...Array.from({ length: 8 }, (_, i) => cls(`x${i}`, "promotional")),
      cls("x8", "pain"), cls("x9", "workaround"),
      cls("r1", "pain"), cls("r2", "pain"), cls("r3", "other"),
    ];
    const sig = signalBySource({ posts, classifications });
    expect(sig.find((r) => r.source === "x")).toMatchObject({ classified: 10, promotional: 8, evidence: 2, offTopic: 0 });
    expect(sig.find((r) => r.source === "reddit")).toMatchObject({ classified: 3, promotional: 0, evidence: 2, offTopic: 1 });

    const f = reportFacts({
      id: "s", title: "t", createdAt: "", updatedAt: "", posts, classifications, insights: [], audits: [], log: [],
      brief: { problemStatement: "", context: "", targetUsers: "", researchQuestions: [], hypotheses: [], searchQueries: [], subreddits: [], approved: true },
    });
    expect(f.relevant).toBe(4);
    expect(f.promotional).toBe(8);
    expect(f.autoLimitations.some((l) => l.startsWith("80% of X posts were promotional"))).toBe(true);
  });

  it("flags a source whose search phrases matched mostly off-topic posts", () => {
    const posts = Array.from({ length: 20 }, (_, i) => post(`x${i}`, "x"));
    const classifications = posts.map((p, i) => cls(p.id, i < 14 ? "other" : "pain"));
    const f = reportFacts({
      id: "s", title: "t", createdAt: "", updatedAt: "", posts, classifications, insights: [], audits: [], log: [],
      brief: { problemStatement: "", context: "", targetUsers: "", researchQuestions: [], hypotheses: [], searchQueries: [], subreddits: [], approved: true },
    });
    expect(f.autoLimitations.some((l) => l.startsWith("70% of X posts were off-topic"))).toBe(true);
  });

  it("ranks search phrases by how many of their posts became evidence", () => {
    const mk = (id: string, channel: string): Post => ({ ...post(id, "x"), channel });
    const posts = [mk("a1", "X search: my invoices are overdue"), mk("a2", "X search: my invoices are overdue"), mk("b1", "X search: I lose money waiting"), mk("b2", "X search: I lose money waiting"), mk("b3", "X search: I lose money waiting")];
    const y = yieldByChannel({ posts, classifications: [cls("a1", "pain"), cls("a2", "promotional"), cls("b1", "other"), cls("b2", "other"), cls("b3", "pain")] });
    expect(y.map((r) => [r.channel.slice(10), r.evidence, r.classified])).toEqual([["my invoices are overdue", 1, 2], ["I lose money waiting", 1, 3]]);
  });
});
