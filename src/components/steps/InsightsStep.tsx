"use client";
import { useMemo } from "react";
import { KINDS, KIND_LABELS, NON_EVIDENCE, SOURCE_LABELS, isEvidence, type Insight, type Study } from "@/lib/types";
import { signalBySource } from "@/lib/reportData";
import type { StepProps } from "../Workspace";
import { call, json } from "../api";

const CONF: Record<Insight["confidence"], string> = { high: "bg-ok-soft text-ok", medium: "bg-warn-soft text-warn", low: "bg-danger-soft text-danger" };

type ClassifyStep = { study: Study; remaining: number; attempted: number };

export default function InsightsStep({ study, setStudy, run, busy, status, go }: StepProps) {
  const posts = useMemo(() => new Map(study.posts.map((p) => [p.id, p])), [study.posts]);
  const cls = useMemo(() => new Map(study.classifications.map((c) => [c.postId, c])), [study.classifications]);
  const unclassified = study.posts.length - study.classifications.length;
  const relevant = study.classifications.filter(isEvidence);
  const signal = useMemo(() => signalBySource(study), [study]);
  const promotional = signal.reduce((a, r) => a + r.promotional, 0);
  const verified = study.classifications.filter((c) => c.quoteVerified).length;
  const kindCounts = KINDS.filter((k) => !NON_EVIDENCE.includes(k)).map((k) => [k, relevant.filter((c) => c.kind === k).length] as const);
  const kmax = Math.max(1, ...kindCounts.map(([, n]) => n));
  const smax = Math.max(1, ...study.insights.map((i) => i.score));

  const stats = [
    ["Posts collected", study.posts.length],
    ["Classified", study.classifications.length],
    ["User voice (evidence)", relevant.length],
    ["Promotional, excluded", promotional],
    ["Quotes verified", verified],
  ] as const;

  return (
    <div className="grid grid-cols-1 gap-6">
      <section className="card grid gap-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-xl">
            <h2 className="text-lg font-bold">Analyze</h2>
            <p className="hint">Each post is classified (pain, workaround, request…) with a verbatim quote checked against the source, then grouped into themes. Scores count distinct authors, so one loud person can&apos;t dominate.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            {study.insights.length > 0 && unclassified === 0 && (
              <button className="btn-ghost" disabled={!!busy} onClick={() => run("Re-synthesizing themes", async () => {
                setStudy(await call<Study>(`/api/studies/${study.id}/analyze`, json("POST", { synthesizeOnly: true })));
              })}>Re-synthesize</button>
            )}
            <button className="btn-primary" disabled={!!busy || !study.posts.length} onClick={() => run(unclassified ? `Classifying ${unclassified} posts` : "Synthesizing insights", async () => {
              // Classify in short requests (hosting limits cap each at about 60 s), then synthesize.
              const total = unclassified;
              let left = unclassified;
              while (left > 0) {
                const r = await call<ClassifyStep>(`/api/studies/${study.id}/analyze`, json("POST", { step: "classify" }));
                setStudy(r.study);
                if (r.remaining >= left) break; // the model skipped every post in this chunk: stop rather than loop
                left = r.remaining;
                if (left > 0) status(`Classified ${total - left} of ${total} posts`);
              }
              status("Synthesizing insights");
              setStudy(await call<Study>(`/api/studies/${study.id}/analyze`, json("POST", { synthesizeOnly: true })));
            })}>{unclassified ? `Analyze ${unclassified} new posts` : "Run analysis"}</button>
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {stats.map(([k, v]) => (
            <div key={k} className="rounded-lg bg-bg p-3"><dt className="hint">{k}</dt><dd className="text-2xl font-extrabold tabular-nums">{v}</dd></div>
          ))}
        </dl>
        {relevant.length > 0 && (
          <div>
            <h3 className="mb-2 text-sm font-bold">What relevant posts contain</h3>
            <ul className="grid gap-1.5 sm:grid-cols-2 sm:gap-x-8">
              {kindCounts.map(([k, n]) => (
                <li key={k} className="grid grid-cols-[9.5rem_minmax(0,1fr)_2.5rem] items-center gap-3 text-sm">
                  <span>{KIND_LABELS[k]}</span>
                  <span className="h-2.5 overflow-hidden rounded bg-bg"><span className="block h-full rounded bg-accent" style={{ width: `${(n / kmax) * 100}%` }} /></span>
                  <span className="text-right tabular-nums">{n}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {study.insights.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line p-8 text-center hint">{study.posts.length ? "Run the analysis to see scored insights." : "Collect some feedback first."}</p>
      ) : (
        <section className="grid gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-bold">{study.insights.length} insights, strongest first</h2>
            <div className="flex gap-3">
              <button className="btn-ghost" onClick={() => go("kit")}>Build primary kit →</button>
              <button className="btn-primary" onClick={() => go("audit")}>Audit a wireframe →</button>
            </div>
          </div>
          {study.insights.map((i) => (
            <article key={i.id} className="card grid gap-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <span className="chip bg-ink text-surface">{i.id}</span>
                    <span className="chip bg-accent-soft text-accent">{KIND_LABELS[i.kind]}</span>
                    <span className={`chip ${CONF[i.confidence]}`}>{i.confidence} confidence</span>
                  </div>
                  <h3 className="text-lg font-bold">{i.title}</h3>
                </div>
                <div className="w-40 shrink-0 text-right">
                  <div className="text-2xl font-extrabold tabular-nums">{i.score}</div>
                  <div className="mt-1 h-2 overflow-hidden rounded bg-bg"><div className="ml-auto h-full rounded bg-accent" style={{ width: `${(i.score / smax) * 100}%` }} /></div>
                  <div className="hint mt-1">score</div>
                </div>
              </div>
              <p>{i.statement}</p>
              <p className="hint">{i.distinctAuthors} distinct authors · {i.postCount} posts · intensity {i.avgIntensity}/3 · {i.sources.map((s) => SOURCE_LABELS[s]).join(", ")}</p>
              {i.quotes.length > 0 && (
                <ul className="grid gap-2">
                  {i.quotes.map((q) => {
                    const p = posts.get(q.postId);
                    return (
                      <li key={q.postId} className="border-l-4 border-accent bg-bg px-4 py-2 text-[15px]">
                        “{q.text}”
                        <span className="hint ml-2">{p?.channel ?? (p ? SOURCE_LABELS[p.source] : "")}{p?.url && <> · <a className="text-accent underline" href={p.url} target="_blank" rel="noreferrer">source</a></>}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
              <details className="text-sm">
                <summary className="cursor-pointer font-semibold">Reasoning and all {i.postCount} pieces of evidence</summary>
                <p className="mt-2">{i.reasoning}</p>
                <ul className="mt-3 grid gap-1.5">
                  {i.evidencePostIds.map((pid) => {
                    const p = posts.get(pid);
                    const c = cls.get(pid);
                    return (
                      <li key={pid} className="text-muted">
                        <span className="font-mono text-xs">{c ? KIND_LABELS[c.kind] : ""} · {c?.intensity}/3</span> {c?.summary}
                        {p?.url && <> <a className="text-accent underline" href={p.url} target="_blank" rel="noreferrer">source</a></>}
                      </li>
                    );
                  })}
                </ul>
              </details>
            </article>
          ))}
        </section>
      )}
    </div>
  );
}
