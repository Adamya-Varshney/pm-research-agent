import { describe, expect, it } from "vitest";
import { parseUpload } from "@/lib/ingest";

const notes = `P1: I send three reminders before I even get a reply.

P1: Honestly I just stopped taking clients who won't pay a deposit.

Participant 2 – We track invoices in a spreadsheet and it's always out of date.

P2: Chasing is the part of the job I hate most.

Interviewee 3: I've never had a late payment problem, to be fair.

A general note with no speaker label.`;

describe("interview notes as text", () => {
  it("credits labelled blocks to their participant and strips the label", () => {
    const posts = parseUpload(notes, "text", "interview", "Interviews");
    expect(posts).toHaveLength(6);
    expect(posts[0].text).toBe("I send three reminders before I even get a reply.");
    expect(posts[2].text.startsWith("We track invoices")).toBe(true);
    const authors = posts.map((p) => p.authorHash);
    expect(authors[0]).toBe(authors[1]); // P1 twice = one person
    expect(authors[2]).toBe(authors[3]); // "Participant 2" and "P2" = one person
    expect(new Set(authors.slice(0, 5)).size).toBe(3); // P1, P2, P3
    expect(authors[5]).not.toBe(authors[0]); // unlabelled block = its own author
  });

  it("leaves other sources alone", () => {
    const posts = parseUpload("P1: not a speaker on X\n\nP1: another post", "text", "x");
    expect(posts[0].text.startsWith("P1:")).toBe(true);
    expect(posts[0].authorHash).not.toBe(posts[1].authorHash);
  });
});

describe("interview notes as CSV", () => {
  it("uses a participant column as the author", () => {
    const csv = "participant,quote\nP1,I send three reminders first.\nP1,I ask for deposits now.\nP2,Spreadsheets go stale.\n";
    const posts = parseUpload(csv, "csv", "interview");
    expect(posts).toHaveLength(3);
    expect(posts[0].authorHash).toBe(posts[1].authorHash);
    expect(posts[2].authorHash).not.toBe(posts[0].authorHash);
  });
});
