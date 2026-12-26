import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseUpload } from "@/lib/ingest";

const fixture = (name: string) => readFileSync(path.join(__dirname, "fixtures", name), "utf8");
const authors = (posts: { authorHash: string }[]) => new Set(posts.map((p) => p.authorHash)).size;

describe("upload formats people actually export", () => {
  it("Reddit CSV: keeps title-only posts, skips removed and tiny ones, reads epoch dates, scores and permalinks", () => {
    const posts = parseUpload(fixture("reddit-export.csv"), "csv", "reddit");
    expect(posts.map((p) => p.text)).toEqual(["My client hasn't paid in 90 days. What now?", "I spend every Friday afternoon chasing invoices & it kills me"]);
    expect(posts[0]).toMatchObject({ title: undefined, channel: "freelance", score: 1204, url: "https://www.reddit.com/r/freelance/comments/abc/" });
    expect(posts[0].createdAt).toBe(new Date(1734000000 * 1000).toISOString());
    expect(posts[1].title).toBe("Chasing invoices every Friday");
    expect(authors(posts)).toBe(2);
  });

  it("Reddit thread JSON: reads the post and its comments, drops deleted ones", () => {
    const posts = parseUpload(fixture("reddit-thread.json"), "json", "reddit");
    expect(posts).toHaveLength(2);
    expect(posts[1]).toMatchObject({ text: "Same here, I now send a reminder at day 7, 14 and 30.", score: 30, channel: "graphic_design" });
  });

  it("X scraper JSON Lines: full_text, nested author and Twitter-style dates", () => {
    const posts = parseUpload(fixture("x-scraper.jsonl"), "json", "x");
    expect(posts).toHaveLength(2);
    // Nested { author: { userName } } must not collapse everyone into one author.
    expect(authors(posts)).toBe(2);
    expect(posts[0]).toMatchObject({ url: "https://x.com/i/web/status/1", score: 4, createdAt: "2026-12-24T10:00:00.000Z" });
    expect(JSON.stringify(posts)).not.toMatch(/alice|bob/i);
  });

  it("Facebook group CSV: message, from_name, created_time, permalink_url, group_name", () => {
    const posts = parseUpload(fixture("facebook-group.csv"), "csv", "facebook_group");
    expect(posts).toHaveLength(2);
    expect(posts[0]).toMatchObject({ channel: "Freelance Designers", url: "https://facebook.com/groups/1/posts/2", createdAt: "2026-11-02T09:00:00.000Z" });
    expect(authors(posts)).toBe(2);
    expect(JSON.stringify(posts)).not.toMatch(/Dana|Eli"/);
  });

  it("Excel CSV with a byte-order mark, semicolons and CRLF line endings", () => {
    const posts = parseUpload(fixture("excel-semicolon.csv"), "csv", "other");
    expect(posts.map((p) => p.text)).toEqual(["Client paid 3 months late and asked for a discount", "Spent two hours writing polite reminder emails today"]);
    expect(authors(posts)).toBe(2);
  });

  it("explains what is wrong with a file it cannot read", () => {
    expect(() => parseUpload("{not json", "json", "other")).toThrow(/valid JSON/);
    expect(() => parseUpload('{"foo": 1}', "json", "other")).toThrow(/array of objects/);
  });

});
