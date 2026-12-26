import { describe, expect, it } from "vitest";
import { isEvidence, type Classification, type Post } from "@/lib/types";
import { reportFacts, signalBySource } from "@/lib/reportData";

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
});
