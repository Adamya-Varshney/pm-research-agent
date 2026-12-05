import { describe, expect, it } from "vitest";
import { hashAuthor, quoteInSource, scrubPII } from "@/lib/text";
import { mergePosts, parseUpload } from "@/lib/ingest";
import { scoreInsight } from "@/lib/agent";
import type { Classification, Post } from "@/lib/types";

describe("quote verification", () => {
  const src = "Honestly I spend 3 hours every Friday chasing clients who haven't paid. It's exhausting!";
  it("accepts an exact sentence regardless of case, punctuation and curly quotes", () => {
    expect(quoteInSource("I spend 3 hours every Friday chasing clients who haven’t paid", src)).toBe(true);
  });
  it("rejects paraphrases", () => {
    expect(quoteInSource("I waste three hours each Friday chasing unpaid clients", src)).toBe(false);
  });
  it("rejects fragments too short to be evidence", () => {
    expect(quoteInSource("It's exhausting", src)).toBe(false);
  });
});

describe("privacy", () => {
  it("strips emails, phone numbers and handles", () => {
    const out = scrubPII("Email me at jane.doe@example.com or call +1 (555) 123-4567, cc u/someone and @handle");
    expect(out).not.toMatch(/jane|555|someone|handle/);
    expect(out).toContain("[email]");
    expect(out).toContain("[phone]");
    expect(scrubPII("Prices went from 1200 to 1500 in 2026")).toBe("Prices went from 1200 to 1500 in 2026");
  });
  it("hashes authors stably and never returns the handle", () => {
    const a = hashAuthor("reddit", "u/Alice", "x");
    expect(a).toBe(hashAuthor("reddit", "alice", "y"));
    expect(a).not.toContain("alice");
    expect(hashAuthor("reddit", "[deleted]", "p1")).not.toBe(hashAuthor("reddit", "[deleted]", "p2"));
  });
});

describe("ingest", () => {
  it("maps flexible CSV columns and skips short rows", () => {
    const csv = "Username,Body,Created_At,Link\nbob,This tool loses my invoices every single week,2026-01-02,https://x.com/1\namy,ok,2026-01-03,\n";
    const posts = parseUpload(csv, "csv", "x");
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ source: "x", url: "https://x.com/1", createdAt: "2026-01-02T00:00:00.000Z" });
  });
  it("splits pasted text on blank lines and dedupes on merge", () => {
    const posts = parseUpload("First post about late payments from clients\n\nSecond post about invoicing software pain", "text", "facebook_group");
    expect(posts).toHaveLength(2);
    const again = parseUpload("first post about LATE payments from clients!", "text", "facebook_group");
    const merged = mergePosts(posts, again);
    expect(merged).toMatchObject({ added: 0, duplicates: 1 });
  });
});

describe("insight scoring", () => {
  const now = Date.parse("2026-12-01");
  const mk = (id: string, author: string, channel: string, days: number): Post => ({
    id, source: "reddit", channel, authorHash: author, text: "t", collectedAt: "",
    createdAt: new Date(now - days * 86_400_000).toISOString(),
  });
  const c = (postId: string, intensity: 1 | 2 | 3, quote = ""): Classification => ({
    postId, relevance: 1, kind: "pain", intensity, summary: "", quote, quoteVerified: Boolean(quote),
  });

  it("counts distinct authors, not posts", () => {
    const posts = [mk("a", "u1", "r/x", 0), mk("b", "u1", "r/x", 0), mk("c", "u2", "r/x", 0)];
    const ins = scoreInsight({ title: "", statement: "", kind: "pain", reasoning: "", evidencePostIds: ["a", "b", "c", "ghost"] },
      "I1", new Map(posts.map((p) => [p.id, p])), new Map([c("a", 3), c("b", 3), c("c", 3)].map((x) => [x.postId, x])), now);
    expect(ins.postCount).toBe(3); // unknown id dropped
    expect(ins.distinctAuthors).toBe(2);
    expect(ins.score).toBeCloseTo(2 * 3 * 1, 1);
    expect(ins.confidence).toBe("low");
  });

  it("caps confidence at medium when all evidence comes from one community", () => {
    const posts = Array.from({ length: 9 }, (_, i) => mk(`p${i}`, `u${i}`, "r/only", 30));
    const ins = scoreInsight({ title: "", statement: "", kind: "pain", reasoning: "", evidencePostIds: posts.map((p) => p.id) },
      "I1", new Map(posts.map((p) => [p.id, p])), new Map(posts.map((p) => [p.id, c(p.id, 2, "a real verified quote here")])), now);
    expect(ins.distinctAuthors).toBe(9);
    expect(ins.confidence).toBe("medium");
    expect(ins.quotes).toHaveLength(3);
  });

  it("weights old evidence down but never to zero", () => {
    const posts = [mk("old", "u1", "r/x", 365 * 5)];
    const ins = scoreInsight({ title: "", statement: "", kind: "pain", reasoning: "", evidencePostIds: ["old"] },
      "I1", new Map(posts.map((p) => [p.id, p])), new Map([["old", c("old", 2)]]), now);
    expect(ins.score).toBeGreaterThanOrEqual(1); // floor is half weight: 1 author x 2 x 0.5
    expect(ins.score).toBeLessThan(1.1);
  });
});
