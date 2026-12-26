import { SOURCE_LABELS, isEvidence, type Classification, type Insight, type Post, type Source, type Study } from "./types";

/** Facts for the report, computed from stored data so no number in it comes from a model. */
export interface ReportFacts {
  posts: number;
  classified: number;
  relevant: number;
  verifiedQuotes: number;
  distinctAuthors: number;
  bySource: { source: Source; label: string; posts: number }[];
  topChannels: { channel: string; posts: number }[];
  dateRange: { from: string; to: string } | null;
  confidence: Record<Insight["confidence"], number>;
  synthetic: boolean;
  evidence: { post: Post; cls: Classification; insightIds: string[] }[];
  coverage: { insightId: string; byAudit: (string | null)[] }[];
  autoLimitations: string[];
  signal: SourceSignal[];
  promotional: number;
  yields: ChannelYield[];
}

export const isRelevant = isEvidence;

export interface ChannelYield {
  channel: string;
  classified: number;
  evidence: number;
  promotional: number;
}

/** Per search phrase / community: what share of collected posts became evidence. Shows which phrases are worth paying for. */
export function yieldByChannel(s: Pick<Study, "posts" | "classifications">): ChannelYield[] {
  const ch = new Map(s.posts.map((p) => [p.id, p.channel]));
  const m = new Map<string, ChannelYield>();
  for (const c of s.classifications) {
    const channel = ch.get(c.postId);
    if (!channel) continue;
    const row = m.get(channel) ?? { channel, classified: 0, evidence: 0, promotional: 0 };
    row.classified++;
    if (c.kind === "promotional") row.promotional++;
    else if (isEvidence(c)) row.evidence++;
    m.set(channel, row);
  }
  return [...m.values()].sort((a, b) => b.evidence / b.classified - a.evidence / a.classified || b.classified - a.classified);
}

export interface SourceSignal {
  source: Source;
  label: string;
  classified: number;
  /** Marketing aimed at the users, excluded from evidence. */
  promotional: number;
  /** Off-topic or below the relevance bar. */
  offTopic: number;
  evidence: number;
}

/** Per source: how much of what was collected is real user voice. The basis for "is this source worth paying for?". */
export function signalBySource(s: Pick<Study, "posts" | "classifications">): SourceSignal[] {
  const src = new Map(s.posts.map((p) => [p.id, p.source]));
  const m = new Map<Source, SourceSignal>();
  for (const c of s.classifications) {
    const source = src.get(c.postId);
    if (!source) continue;
    const row = m.get(source) ?? { source, label: SOURCE_LABELS[source], classified: 0, promotional: 0, offTopic: 0, evidence: 0 };
    row.classified++;
    if (c.kind === "promotional") row.promotional++;
    else if (isEvidence(c)) row.evidence++;
    else row.offTopic++;
    m.set(source, row);
  }
  return [...m.values()].sort((a, b) => b.classified - a.classified);
}

export function reportFacts(s: Study): ReportFacts {
  const posts = new Map(s.posts.map((p) => [p.id, p]));
  const relevant = s.classifications.filter(isRelevant).filter((c) => posts.has(c.postId));
  const relPosts = relevant.map((c) => posts.get(c.postId)!);

  const srcCount = new Map<Source, number>();
  s.posts.forEach((p) => srcCount.set(p.source, (srcCount.get(p.source) ?? 0) + 1));
  const chCount = new Map<string, number>();
  s.posts.forEach((p) => {
    const ch = p.channel ?? SOURCE_LABELS[p.source];
    chCount.set(ch, (chCount.get(ch) ?? 0) + 1);
  });
  const dates = s.posts.map((p) => p.createdAt).filter((d): d is string => Boolean(d)).sort();

  const inInsights = new Map<string, string[]>();
  s.insights.forEach((i) => i.evidencePostIds.forEach((pid) => inInsights.set(pid, [...(inInsights.get(pid) ?? []), i.id])));

  const confidence = { high: 0, medium: 0, low: 0 };
  s.insights.forEach((i) => confidence[i.confidence]++);

  const synthetic = s.posts.some((p) => /synthetic/i.test(p.channel ?? ""));
  const channels = new Set(relPosts.map((p) => p.channel ?? p.source));
  const sources = new Set(relPosts.map((p) => p.source));
  const autoLimitations: string[] = [];
  if (synthetic) autoLimitations.push("This study contains SYNTHETIC test data. Its findings are not evidence about real users.");
  if (relevant.length < 50) autoLimitations.push(`Small sample: ${relevant.length} relevant pieces of feedback. Treat every theme as a hypothesis to test, not a fact.`);
  if (sources.size === 1) autoLimitations.push(`All relevant evidence comes from one source type (${SOURCE_LABELS[[...sources][0]]}), which over-represents its users.`);
  if (channels.size === 1) autoLimitations.push("All relevant evidence comes from a single community, so confidence is capped at medium.");
  if (s.posts.length && s.posts.every((p) => p.source !== "interview" && p.source !== "survey"))
    autoLimitations.push("No primary research yet: frequency, cost and willingness to pay are not measured, only mentioned.");
  const signal = signalBySource(s);
  const promotional = signal.reduce((a, r) => a + r.promotional, 0);
  for (const r of signal)
    if (r.classified >= 10 && r.promotional / r.classified >= 0.3)
      autoLimitations.push(`${Math.round((r.promotional / r.classified) * 100)}% of ${r.label} posts were promotional and were excluded; that source's remaining sample is smaller than it looks.`);
  for (const r of signal)
    if (r.classified >= 20 && r.offTopic / r.classified >= 0.5)
      autoLimitations.push(`${Math.round((r.offTopic / r.classified) * 100)}% of ${r.label} posts were off-topic: the search phrases matched loosely. Tighten them before collecting more from this source.`);
  const unverified = relevant.filter((c) => !c.quoteVerified).length;
  if (unverified) autoLimitations.push(`${unverified} relevant posts had no quote that could be verified word for word; their summaries are model-written.`);
  if (s.posts.length > s.classifications.length)
    autoLimitations.push(`${s.posts.length - s.classifications.length} collected posts are not yet classified and are not reflected in the findings.`);

  return {
    posts: s.posts.length,
    classified: s.classifications.length,
    relevant: relevant.length,
    verifiedQuotes: relevant.filter((c) => c.quoteVerified).length,
    distinctAuthors: new Set(relPosts.map((p) => p.authorHash)).size,
    bySource: [...srcCount].map(([source, n]) => ({ source, label: SOURCE_LABELS[source], posts: n })).sort((a, b) => b.posts - a.posts),
    topChannels: [...chCount].map(([channel, n]) => ({ channel, posts: n })).sort((a, b) => b.posts - a.posts).slice(0, 8),
    dateRange: dates.length ? { from: dates[0].slice(0, 10), to: dates[dates.length - 1].slice(0, 10) } : null,
    confidence,
    synthetic,
    evidence: relevant
      .map((cls) => ({ post: posts.get(cls.postId)!, cls, insightIds: inInsights.get(cls.postId) ?? [] }))
      .sort((a, b) => (a.insightIds[0] ?? "I999").localeCompare(b.insightIds[0] ?? "I999", undefined, { numeric: true }) || b.cls.intensity - a.cls.intensity),
    coverage: s.insights.map((i) => ({
      insightId: i.id,
      byAudit: s.audits.map((a) => a.coverage.find((c) => c.insightId === i.id)?.status ?? null),
    })),
    autoLimitations,
    signal,
    promotional,
    yields: yieldByChannel(s),
  };
}

export const VERDICT_LABEL: Record<string, string> = {
  supported: "Supported",
  partially_supported: "Partly supported",
  not_supported: "Not supported",
  insufficient_evidence: "Not enough evidence",
};
