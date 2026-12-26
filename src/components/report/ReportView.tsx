"use client";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { KIND_LABELS, SOURCE_LABELS, type Insight, type Study } from "@/lib/types";
import { reportFacts, VERDICT_LABEL } from "@/lib/reportData";
import { call } from "../api";
import OpportunityMap from "./OpportunityMap";

const CONF: Record<Insight["confidence"], string> = {
  high: "bg-ok-soft text-ok",
  medium: "bg-warn-soft text-warn",
  low: "bg-line text-muted",
};
const VERDICT_STYLE: Record<string, string> = {
  supported: "bg-ok-soft text-ok",
  partially_supported: "bg-warn-soft text-warn",
  not_supported: "bg-danger-soft text-danger",
  insufficient_evidence: "bg-line text-muted",
};
const SEV = ["", "Cosmetic", "Minor", "Major", "Blocker"];
const SEV_STYLE = ["", "bg-line text-muted", "bg-accent-soft text-accent", "bg-warn-soft text-warn", "bg-danger-soft text-danger"];
const COV: Record<string, { label: string; cls: string }> = {
  addressed: { label: "Addressed", cls: "bg-ok-soft text-ok" },
  partially: { label: "Partly", cls: "bg-warn-soft text-warn" },
  missing: { label: "Missing", cls: "bg-danger-soft text-danger" },
};

/** Insight citations. An AI claim with no valid citation is flagged, not hidden. */
function Cite({ ids }: { ids: string[] }) {
  if (!ids.length) return <span className="chip ml-1 bg-warn-soft text-warn" title="The model gave no valid insight id for this claim">uncited</span>;
  return (
    <span className="ml-1 inline-flex flex-wrap gap-1 align-middle">
      {ids.map((id) => (
        <a key={id} href={`#${id}`} className="chip bg-accent-soft text-accent no-underline hover:brightness-95">{id}</a>
      ))}
    </span>
  );
}

function Section({ n, id, title, lead, children }: { n: number; id: string; title: string; lead?: string; children: ReactNode }) {
  return (
    <section id={id} className="grid scroll-mt-6 grid-cols-1 gap-4 border-t border-line pt-8">
      <header className="break-after-avoid">
        <p className="text-xs font-bold tracking-widest text-accent uppercase">Section {n}</p>
        <h2 className="text-xl font-extrabold tracking-tight sm:text-2xl">{title}</h2>
        {lead && <p className="hint mt-1 max-w-3xl">{lead}</p>}
      </header>
      {children}
    </section>
  );
}

function Stat({ value, label }: { value: ReactNode; label: string }) {
  return (
    <div className="rounded-lg border border-line bg-surface p-3">
      <div className="text-2xl font-extrabold tabular-nums">{value}</div>
      <div className="hint">{label}</div>
    </div>
  );
}

function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-line">
      <table className="w-full min-w-[560px] border-collapse text-left text-sm">
        <thead className="bg-bg text-xs tracking-wide text-muted uppercase">
          <tr>{head.map((h) => <th key={h} className="px-3 py-2 font-semibold">{h}</th>)}</tr>
        </thead>
        <tbody className="[&_td]:border-t [&_td]:border-line [&_td]:px-3 [&_td]:py-2 [&_td]:align-top">{children}</tbody>
      </table>
    </div>
  );
}

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "–");

export default function ReportView() {
  const { id } = useParams<{ id: string }>();
  const [study, setStudy] = useState<Study | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    call<Study>(`/api/studies/${id}`).then(setStudy).catch((e) => setErr(e.message));
  }, [id]);

  const facts = useMemo(() => (study ? reportFacts(study) : null), [study]);

  const generate = async () => {
    setBusy(true);
    setErr("");
    try {
      setStudy(await call<Study>(`/api/studies/${id}/synthesis`, { method: "POST" }));
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy(false);
  };

  if (!study || !facts) return <p className={err ? "text-danger" : "hint"}>{err || "Loading report…"}</p>;

  const s = study;
  const syn = s.synthesis;
  const b = s.brief;
  const imp = new Map(syn?.implications.map((m) => [m.insightId, m]) ?? []);
  const posts = new Map(s.posts.map((p) => [p.id, p]));
  const maxSrc = Math.max(1, ...facts.bySource.map((x) => x.posts));
  const sections = [
    ["summary", "Executive summary"],
    ["objectives", "Objectives"],
    ["answers", "Research questions answered"],
    ["hypotheses", "Hypothesis scorecard"],
    ["method", "Method and sample"],
    ["insights", "Detailed insights"],
    ["map", "Opportunity map"],
    ["jobs", "Jobs to be done"],
    ["audit", "UI/UX audit"],
    ["primary", "Primary research plan"],
    ["limits", "Limitations"],
    ["appendix", "Appendix: evidence and reasoning log"],
  ] as const;

  return (
    <article className="mx-auto grid max-w-4xl grid-cols-1 gap-8 print:max-w-none">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/studies/${s.id}`} className="text-sm font-semibold text-accent">← Back to study</Link>
        <div className="flex flex-wrap gap-2">
          <button className="btn-ghost" onClick={generate} disabled={busy || !s.insights.length}>
            {busy ? "Writing narrative… (up to a minute)" : syn ? "Regenerate narrative" : "Generate narrative"}
          </button>
          <a className="btn-ghost" href={`/api/studies/${s.id}/report`}>Markdown</a>
          <button className="btn-primary" onClick={() => window.print()}>Print / Save as PDF</button>
        </div>
      </div>
      {err && <p className="rounded-lg bg-danger-soft p-3 text-danger" role="alert">{err}</p>}

      {facts.synthetic && (
        <div className="rounded-xl border-2 border-danger bg-danger-soft p-4 text-danger" role="note">
          <b>SYNTHETIC TEST DATA.</b> This report was produced from made-up feedback to demonstrate the pipeline. None of its findings describe real users.
        </div>
      )}

      {/* Cover */}
      <header className="grid gap-3">
        <p className="text-xs font-bold tracking-widest text-accent uppercase">User research report</p>
        <h1 className="text-3xl font-extrabold tracking-tight text-balance sm:text-4xl">{s.title}</h1>
        {syn && <p className="text-lg text-balance sm:text-xl">{syn.headline}</p>}
        <p className="hint">
          {new Date().toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })}
          {syn && <> · narrative by {syn.model}, {new Date(syn.generatedAt).toLocaleString()}</>}
          {" "}· all numbers computed from stored data
        </p>
        {!syn && (
          <p className="rounded-lg bg-warn-soft p-3 text-sm text-warn print:hidden">
            {s.insights.length
              ? "The factual sections are ready. Generate the narrative to add the summary, answers, hypothesis verdicts, implications and recommendation."
              : "Run the analysis on the Insights step first. The report is built from scored insights."}
          </p>
        )}
        <nav aria-label="Contents" className="card mt-2 print:hidden">
          <h2 className="mb-2 text-sm font-bold">Contents</h2>
          <ol className="grid list-decimal gap-x-6 gap-y-1 pl-5 text-sm sm:grid-cols-2">
            {sections.map(([a, t]) => <li key={a}><a className="text-accent" href={`#${a}`}>{t}</a></li>)}
          </ol>
        </nav>
      </header>

      <Section n={1} id="summary" title="Executive summary">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <Stat value={facts.posts} label="posts collected" />
          <Stat value={facts.relevant} label="judged relevant" />
          <Stat value={facts.distinctAuthors} label="distinct people" />
          <Stat value={s.insights.length} label="insights" />
          <Stat value={pct(facts.verifiedQuotes, facts.relevant)} label="quotes verified" />
        </div>
        {syn ? (
          <>
            <p className="text-[17px] leading-relaxed">{syn.executiveSummary}</p>
            <div>
              <h3 className="mb-2 font-bold">Key takeaways</h3>
              <ol className="grid list-decimal gap-2 pl-5">
                {syn.keyTakeaways.map((t, i) => <li key={i}>{t.text}<Cite ids={t.insightIds} /></li>)}
              </ol>
            </div>
            <div className="break-inside-avoid rounded-xl border-l-4 border-accent bg-accent-soft p-4">
              <p className="text-xs font-bold tracking-widest text-accent uppercase">Recommendation</p>
              <p className="mt-1 text-lg font-bold">{syn.recommendation.decision}</p>
              <p className="mt-1">{syn.recommendation.rationale}</p>
              <h3 className="mt-3 text-sm font-bold">Next steps, in priority order</h3>
              <ol className="mt-1 grid list-decimal gap-1 pl-5">{syn.recommendation.nextSteps.map((x, i) => <li key={i}>{x}</li>)}</ol>
            </div>
          </>
        ) : <p className="hint">Narrative not generated yet.</p>}
      </Section>

      <Section n={2} id="objectives" title="Objectives">
        <dl className="grid gap-3">
          <div><dt className="label">Problem statement</dt><dd>{b.problemStatement}</dd></div>
          {b.context && <div><dt className="label">Context</dt><dd>{b.context}</dd></div>}
          {b.targetUsers && <div><dt className="label">Target users</dt><dd>{b.targetUsers}</dd></div>}
        </dl>
      </Section>

      <Section n={3} id="answers" title="Research questions answered" lead="Each answer cites the insights it rests on. Confidence reflects the evidence, not the model's tone.">
        {syn ? (
          <ol className="grid gap-3">
            {syn.questionAnswers.map((q, i) => (
              <li key={i} className="card grid gap-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h3 className="font-bold">Q{i + 1}. {q.question}</h3>
                  <span className={`chip ${CONF[q.confidence]}`}>{q.confidence} confidence</span>
                </div>
                <p>{q.answer}<Cite ids={q.insightIds} /></p>
              </li>
            ))}
          </ol>
        ) : <ul className="grid list-disc gap-1 pl-5">{b.researchQuestions.map((q) => <li key={q}>{q}</li>)}</ul>}
      </Section>

      <Section n={4} id="hypotheses" title="Hypothesis scorecard" lead="A low-confidence insight cannot support a hypothesis on its own; such cases are marked partly supported or not enough evidence.">
        {syn ? (
          <>
            <div className="flex flex-wrap gap-2">
              {Object.keys(VERDICT_LABEL).map((v) => {
                const n = syn.hypotheses.filter((h) => h.verdict === v).length;
                return n ? <span key={v} className={`chip ${VERDICT_STYLE[v]}`}>{n} {VERDICT_LABEL[v].toLowerCase()}</span> : null;
              })}
            </div>
            <Table head={["Hypothesis", "Verdict", "Why"]}>
              {syn.hypotheses.map((h, i) => (
                <tr key={i}>
                  <td className="w-[38%] font-semibold">H{i + 1}. {h.hypothesis}</td>
                  <td><span className={`chip ${VERDICT_STYLE[h.verdict]}`}>{VERDICT_LABEL[h.verdict]}</span></td>
                  <td>{h.rationale}<Cite ids={h.insightIds} /></td>
                </tr>
              ))}
            </Table>
          </>
        ) : <ul className="grid list-disc gap-1 pl-5">{b.hypotheses.map((h) => <li key={h}>{h}</li>)}</ul>}
      </Section>

      <Section n={5} id="method" title="Method and sample" lead="Every number in this section is computed from the stored data, not written by a model.">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="card grid gap-2">
            <h3 className="font-bold">Funnel</h3>
            {[["Collected", facts.posts], ["Classified", facts.classified], ["Relevant", facts.relevant], ["With a verified quote", facts.verifiedQuotes]].map(([l, v]) => (
              <div key={l as string} className="grid grid-cols-[9.5rem_1fr_2.5rem] items-center gap-2 text-sm">
                <span>{l}</span>
                <span className="h-2.5 rounded-full bg-line"><span className="block h-full rounded-full bg-accent" style={{ width: pct(v as number, facts.posts) }} /></span>
                <span className="text-right tabular-nums">{v}</span>
              </div>
            ))}
          </div>
          <div className="card grid content-start gap-2">
            <h3 className="font-bold">Sources</h3>
            {facts.bySource.map((x) => (
              <div key={x.source} className="grid grid-cols-[9.5rem_1fr_2.5rem] items-center gap-2 text-sm">
                <span>{x.label}</span>
                <span className="h-2.5 rounded-full bg-line"><span className="block h-full rounded-full bg-accent" style={{ width: `${(x.posts / maxSrc) * 100}%` }} /></span>
                <span className="text-right tabular-nums">{x.posts}</span>
              </div>
            ))}
            {facts.promotional > 0 && (
              <p className="hint">Promotional posts excluded from evidence: {facts.signal.filter((r) => r.promotional).map((r) => `${r.label} ${r.promotional} of ${r.classified}`).join(", ")}. User-voice share: {facts.signal.map((r) => `${r.label} ${pct(r.evidence, r.classified)}`).join(", ")}.</p>
            )}
            <p className="hint">Communities: {facts.topChannels.map((c) => `${c.channel} (${c.posts})`).join(", ")}</p>
            {facts.dateRange && <p className="hint">Posts dated {facts.dateRange.from} to {facts.dateRange.to}</p>}
          </div>
        </div>
        {facts.yields.filter((y) => y.classified >= 3).length > 1 && (
          <div className="grid gap-2">
            <h3 className="font-bold">Yield by search phrase or community</h3>
            <p className="hint">Share of classified posts that became evidence. Low-yield phrases cost money without adding user voice: drop or rewrite them before collecting more.</p>
            <Table head={["Phrase / community", "Classified", "Evidence", "Yield", "Promotional"]}>
              {facts.yields.filter((y) => y.classified >= 3).slice(0, 12).map((y) => (
                <tr key={y.channel}>
                  <td>{y.channel}</td>
                  <td className="tabular-nums">{y.classified}</td>
                  <td className="tabular-nums">{y.evidence}</td>
                  <td className="tabular-nums font-semibold">{pct(y.evidence, y.classified)}</td>
                  <td className="tabular-nums">{y.promotional}</td>
                </tr>
              ))}
            </Table>
          </div>
        )}
        <div className="card grid gap-2 text-sm">
          <h3 className="font-bold">How insights are scored</h3>
          <p><b>Score</b> = distinct people × average intensity (1–3) × recency weight (0.5–1, older evidence counts less). Counting people rather than posts stops one loud voice from looking like a trend.</p>
          <p><b>Confidence</b>: high needs 8+ people across 2+ communities; medium needs 4+; anything else is low. This study has {facts.confidence.high} high, {facts.confidence.medium} medium and {facts.confidence.low} low-confidence insights.</p>
          <p><b>Quotes</b> are checked word for word against the stored post; a quote that cannot be found is dropped. Author handles are stored only as one-way hashes and contact details are scrubbed.</p>
        </div>
      </Section>

      <Section n={6} id="insights" title="Detailed insights" lead="Ranked by score. Each shows its evidence, what it means, and what to do next.">
        {s.insights.map((i) => {
          const m = imp.get(i.id);
          return (
            <div key={i.id} id={i.id} className="card grid scroll-mt-6 gap-3 break-inside-avoid">
              <div className="flex flex-wrap items-center gap-2">
                <span className="chip bg-ink text-surface">{i.id}</span>
                <span className="chip bg-accent-soft text-accent">{KIND_LABELS[i.kind]}</span>
                <span className={`chip ${CONF[i.confidence]}`}>{i.confidence} confidence</span>
              </div>
              <h3 className="text-lg font-bold">{i.title}</h3>
              <p>{i.statement}</p>
              <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-5">
                {[["Score", i.score], ["People", i.distinctAuthors], ["Posts", i.postCount], ["Intensity", `${i.avgIntensity}/3`], ["Sources", i.sources.map((x) => SOURCE_LABELS[x]).join(", ")]].map(([k, v]) => (
                  <div key={k as string} className="rounded-md bg-bg px-2 py-1.5"><dt className="hint text-xs">{k}</dt><dd className="font-semibold">{v}</dd></div>
                ))}
              </dl>
              {i.quotes.map((q) => {
                const p = posts.get(q.postId);
                return (
                  <blockquote key={q.postId} className="border-l-4 border-accent pl-3 italic">
                    “{q.text}”
                    <span className="hint not-italic"> · {p?.channel ?? (p ? SOURCE_LABELS[p.source] : "")}{p?.url && <> · <a className="text-accent" href={p.url}>source</a></>}</span>
                  </blockquote>
                );
              })}
              <p className="text-sm"><b>Why this is a pattern:</b> {i.reasoning}</p>
              {m && (
                <div className="grid gap-2 rounded-lg bg-accent-soft p-3 text-sm sm:grid-cols-2">
                  <p><b className="text-accent">So what:</b> {m.soWhat}</p>
                  <p><b className="text-accent">Next step:</b> {m.nextStep}</p>
                </div>
              )}
            </div>
          );
        })}
      </Section>

      <Section n={7} id="map" title="Opportunity map" lead="Where each insight sits on breadth (how many people) and depth (how much it hurts). Start in the shaded corner; severe problems few people mention are candidates for interviews, not roadmap items.">
        <div className="card"><OpportunityMap insights={s.insights} /></div>
      </Section>

      <Section n={8} id="jobs" title="Jobs to be done" lead="The progress users are trying to make, phrased without reference to any solution.">
        {syn?.jobsToBeDone.length ? (
          <ul className="grid gap-3 sm:grid-cols-2">
            {syn.jobsToBeDone.map((j, i) => <li key={i} className="card">{j.statement}<Cite ids={j.insightIds} /></li>)}
          </ul>
        ) : <p className="hint">Generate the narrative to add jobs to be done.</p>}
      </Section>

      <Section n={9} id="audit" title="UI/UX audit" lead="Screens checked against Nielsen's heuristics and against the research: does each screen address what users told us?">
        {s.audits.length === 0 ? <p className="hint">No screens audited yet.</p> : (
          <>
            {s.audits.map((a) => {
              const counts = [4, 3, 2, 1].map((v) => [v, a.findings.filter((f) => f.severity === v).length] as const).filter(([, n]) => n);
              return (
                <div key={a.id} className="card grid gap-3">
                  <div className="flex flex-wrap items-start gap-4">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/api/studies/${s.id}/image?file=${encodeURIComponent(a.imageFile)}`} alt={`Audited screen: ${a.imageName}`}
                      className="max-h-48 w-full rounded-md border border-line object-contain sm:w-56" />
                    <div className="grid min-w-0 flex-1 gap-2">
                      <h3 className="font-bold break-words">{a.imageName}</h3>
                      <p className="text-sm">{a.screenSummary}</p>
                      <div className="flex flex-wrap gap-1.5">{counts.map(([v, n]) => <span key={v} className={`chip ${SEV_STYLE[v]}`}>{n} {SEV[v].toLowerCase()}</span>)}</div>
                    </div>
                  </div>
                  <Table head={["Severity", "Finding", "Fix", "Evidence"]}>
                    {a.findings.map((f, k) => (
                      <tr key={k}>
                        <td><span className={`chip ${SEV_STYLE[f.severity]}`}>{SEV[f.severity]}</span></td>
                        <td><b>{f.title}.</b> {f.issue} <span className="hint">({f.heuristic}; {f.location})</span></td>
                        <td>{f.recommendation}</td>
                        <td>{f.evidenceInsightIds.length ? <Cite ids={f.evidenceInsightIds} /> : <span className="hint">heuristic</span>}</td>
                      </tr>
                    ))}
                  </Table>
                </div>
              );
            })}
            <div>
              <h3 className="mb-2 font-bold">Research coverage: insight × screen</h3>
              <Table head={["Insight", ...s.audits.map((a) => a.imageName)]}>
                {facts.coverage.map((c) => {
                  const ins = s.insights.find((i) => i.id === c.insightId)!;
                  return (
                    <tr key={c.insightId}>
                      <td><a className="font-semibold text-accent" href={`#${ins.id}`}>{ins.id}</a> {ins.title}</td>
                      {c.byAudit.map((st, k) => <td key={k}>{st ? <span className={`chip ${COV[st].cls}`}>{COV[st].label}</span> : <span className="hint">not rated</span>}</td>)}
                    </tr>
                  );
                })}
              </Table>
            </div>
          </>
        )}
      </Section>

      <Section n={10} id="primary" title="Primary research plan" lead="What the secondary evidence cannot tell us, and the interviews and survey designed to find out.">
        {!s.kit ? <p className="hint">No primary research kit generated yet.</p> : (
          <div className="grid gap-4">
            <div className="card">
              <h3 className="mb-2 font-bold">Open questions</h3>
              <ul className="grid list-disc gap-1 pl-5">{s.kit.gaps.map((g) => <li key={g}>{g}</li>)}</ul>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="card">
                <h3 className="mb-2 font-bold">Interview guide</h3>
                {s.kit.interviewGuide.map((sec) => (
                  <div key={sec.section} className="mb-3">
                    <h4 className="text-sm font-semibold">{sec.section}</h4>
                    <ol className="grid list-decimal gap-1 pl-5 text-sm">{sec.questions.map((q) => <li key={q}>{q}</li>)}</ol>
                  </div>
                ))}
              </div>
              <div className="grid content-start gap-4">
                <div className="card">
                  <h3 className="mb-2 font-bold">Screener</h3>
                  <ol className="grid list-decimal gap-1 pl-5 text-sm">{s.kit.screener.map((q) => <li key={q}>{q}</li>)}</ol>
                </div>
                <div className="card">
                  <h3 className="mb-2 font-bold">Survey</h3>
                  <ol className="grid list-decimal gap-1.5 pl-5 text-sm">
                    {s.kit.survey.map((q) => <li key={q.question}>{q.question} <span className="hint">({q.type.replace(/_/g, " ")}{q.options.length ? `: ${q.options.join(" / ")}` : ""})</span></li>)}
                  </ol>
                </div>
              </div>
            </div>
          </div>
        )}
      </Section>

      <Section n={11} id="limits" title="Limitations" lead="Read these before acting on any finding.">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="card">
            <h3 className="mb-2 font-bold">Detected from the data</h3>
            <ul className="grid list-disc gap-1.5 pl-5 text-sm">{facts.autoLimitations.map((l) => <li key={l}>{l}</li>)}</ul>
            {!facts.autoLimitations.length && <p className="hint">None detected.</p>}
          </div>
          <div className="card">
            <h3 className="mb-2 font-bold">Noted by the analyst model</h3>
            {syn?.limitations.length
              ? <ul className="grid list-disc gap-1.5 pl-5 text-sm">{syn.limitations.map((l) => <li key={l}>{l}</li>)}</ul>
              : <p className="hint">Generate the narrative to add these.</p>}
          </div>
        </div>
      </Section>

      <Section n={12} id="appendix" title="Appendix: evidence and reasoning log">
        <h3 className="font-bold">A. Evidence table ({facts.evidence.length} relevant posts)</h3>
        <Table head={["Insight", "Kind", "Int.", "Summary and verified quote", "Where"]}>
          {facts.evidence.map(({ post, cls, insightIds }) => (
            <tr key={post.id}>
              <td>{insightIds.length ? <Cite ids={insightIds} /> : <span className="hint">unthemed</span>}</td>
              <td className="whitespace-nowrap">{KIND_LABELS[cls.kind]}</td>
              <td className="tabular-nums">{cls.intensity}</td>
              <td>{cls.summary}{cls.quoteVerified && <span className="mt-1 block italic text-muted">“{cls.quote}”</span>}</td>
              <td className="text-xs">{post.channel ?? SOURCE_LABELS[post.source]}{post.url && <> · <a className="text-accent" href={post.url}>link</a></>}</td>
            </tr>
          ))}
        </Table>
        <h3 className="mt-4 font-bold">B. Reasoning log</h3>
        <ol className="grid gap-2 text-sm">
          {s.log.map((e, i) => (
            <li key={i} className="grid gap-0.5 sm:grid-cols-[10rem_1fr] sm:gap-3">
              <span className="hint">{new Date(e.at).toLocaleString()} · {e.stage}</span>
              <span>{e.summary}</span>
            </li>
          ))}
        </ol>
      </Section>
    </article>
  );
}
