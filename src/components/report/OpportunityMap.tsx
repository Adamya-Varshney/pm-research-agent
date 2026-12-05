import type { Insight } from "@/lib/types";

const COLOR: Record<Insight["confidence"], string> = { high: "var(--ok)", medium: "var(--warn)", low: "var(--muted)" };
const W = 640;
const H = 380;
const P = { l: 56, r: 20, t: 24, b: 52 };

/**
 * Breadth (distinct people) against depth (average intensity). Bubble area is the number of posts,
 * colour is confidence. The top-right quadrant is where a problem is both common and severe.
 */
export default function OpportunityMap({ insights }: { insights: Insight[] }) {
  const maxX = Math.max(4, ...insights.map((i) => i.distinctAuthors)) + 1;
  const maxPosts = Math.max(1, ...insights.map((i) => i.postCount));
  const x = (v: number) => P.l + (v / maxX) * (W - P.l - P.r);
  // Pad the intensity axis so bubbles at 1 or 3 clear the frame and the quadrant labels.
  const y = (v: number) => H - P.b - ((v - 0.6) / 2.8) * (H - P.t - P.b);
  const midX = x(maxX / 2);
  const midY = y(2);
  const ticks = Array.from({ length: maxX + 1 }, (_, i) => i).filter((i) => maxX <= 12 || i % 2 === 0);

  // Nudge insights that land on the same point so every label stays readable.
  const seen = new Map<string, number>();
  const pts = insights.map((i) => {
    const k = `${i.distinctAuthors}|${Math.round(i.avgIntensity * 4)}`; // same column, within ~0.25 intensity
    const n = seen.get(k) ?? 0;
    seen.set(k, n + 1);
    const r = 8 + 14 * Math.sqrt(i.postCount / maxPosts);
    return { i, cx: x(i.distinctAuthors) + n * (2 * r + 4), cy: y(i.avgIntensity), r };
  });

  return (
    <figure className="grid gap-3">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img"
        aria-label="Opportunity map: each insight placed by how many people mention it and how severe it is">
        <rect x={midX} y={P.t} width={W - P.r - midX} height={midY - P.t} fill="var(--accent-soft)" opacity="0.6" />
        <line x1={midX} x2={midX} y1={P.t} y2={H - P.b} stroke="var(--line)" strokeDasharray="4 4" />
        <line x1={P.l} x2={W - P.r} y1={midY} y2={midY} stroke="var(--line)" strokeDasharray="4 4" />
        <line x1={P.l} x2={W - P.r} y1={H - P.b} y2={H - P.b} stroke="var(--muted)" />
        <line x1={P.l} x2={P.l} y1={P.t} y2={H - P.b} stroke="var(--muted)" />
        {ticks.map((t) => (
          <text key={t} x={x(t)} y={H - P.b + 16} textAnchor="middle" fontSize="11" fill="var(--muted)">{t}</text>
        ))}
        {[1, 1.5, 2, 2.5, 3].map((t) => (
          <text key={t} x={P.l - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--muted)">{t}</text>
        ))}
        <text x={(P.l + W - P.r) / 2} y={H - 10} textAnchor="middle" fontSize="12" fill="var(--ink)">Breadth: distinct people mentioning it →</text>
        <text transform={`translate(16 ${(P.t + H - P.b) / 2}) rotate(-90)`} textAnchor="middle" fontSize="12" fill="var(--ink)">Depth: average intensity (1–3) →</text>
        <text x={W - P.r - 8} y={P.t + 16} textAnchor="end" fontSize="11" fontWeight="700" fill="var(--accent)">PRIORITIZE: common and severe</text>
        <text x={P.l + 8} y={P.t + 16} fontSize="11" fontWeight="600" fill="var(--muted)">INVESTIGATE: severe, few people</text>
        <text x={W - P.r - 8} y={H - P.b - 8} textAnchor="end" fontSize="11" fontWeight="600" fill="var(--muted)">MONITOR: common, mild</text>
        <text x={P.l + 8} y={H - P.b - 8} fontSize="11" fontWeight="600" fill="var(--muted)">PARK: rare and mild</text>
        {pts.map(({ i, cx, cy, r }) => (
          <a key={i.id} href={`#${i.id}`}>
            <circle cx={cx} cy={cy} r={r} fill={COLOR[i.confidence]} fillOpacity="0.28" stroke={COLOR[i.confidence]} strokeWidth="2" />
            <text x={cx} y={cy + 4} textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--ink)">{i.id}</text>
            <title>{`${i.id}. ${i.title}: ${i.distinctAuthors} people, intensity ${i.avgIntensity}, ${i.postCount} posts, ${i.confidence} confidence`}</title>
          </a>
        ))}
      </svg>
      <figcaption className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
        {(["high", "medium", "low"] as const).map((c) => (
          <span key={c} className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-full border-2" style={{ borderColor: COLOR[c], background: `color-mix(in srgb, ${COLOR[c]} 28%, transparent)` }} />
            {c} confidence
          </span>
        ))}
        <span>Bubble size = number of posts</span>
      </figcaption>
    </figure>
  );
}
