"use client";
import type { StepProps } from "../Workspace";

const STAGE: Record<string, string> = { brief: "Brief", collect: "Collect", clean: "Clean", classify: "Classify", synthesize: "Synthesize", kit: "Primary kit", audit: "UI audit" };

export default function ReportStep({ study }: StepProps) {
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
      <section className="card grid content-start gap-3">
        <h2 className="text-lg font-bold">Report</h2>
        <p className="hint">One Markdown document with the brief, method, every insight with its quotes and source links, the primary research kit, all audits and the reasoning log. Paste it into Notion, Google Docs or a deck tool.</p>
        <a className="btn-primary" href={`/api/studies/${study.id}/report`}>Download Markdown report</a>
      </section>
      <section className="card">
        <h2 className="mb-1 text-lg font-bold">Reasoning log</h2>
        <p className="hint mb-4">What the agent did, in order, and why. Expand a step for its detail.</p>
        {study.log.length === 0 ? <p className="hint">Nothing yet.</p> : (
          <ol className="relative grid gap-4 border-l-2 border-line pl-5">
            {study.log.map((e, i) => (
              <li key={i} className="relative">
                <span className="absolute -left-[27px] top-1.5 h-3 w-3 rounded-full border-2 border-surface bg-accent" />
                <div className="hint">{new Date(e.at).toLocaleString()} · <b className="text-ink">{STAGE[e.stage] ?? e.stage}</b></div>
                <p className="text-[15px]">{e.summary}</p>
                {e.details && (
                  <details className="text-sm">
                    <summary className="cursor-pointer text-accent">Details</summary>
                    <pre className="mt-1 whitespace-pre-wrap break-words font-sans text-muted">{e.details}</pre>
                  </details>
                )}
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
