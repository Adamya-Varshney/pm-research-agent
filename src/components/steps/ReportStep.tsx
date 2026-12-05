"use client";
import Link from "next/link";
import type { Study } from "@/lib/types";
import { call } from "../api";
import type { StepProps } from "../Workspace";

const STAGE: Record<string, string> = { brief: "Brief", collect: "Collect", clean: "Clean", classify: "Classify", synthesize: "Synthesize", kit: "Primary kit", audit: "UI audit", report: "Report" };

export default function ReportStep({ study, setStudy, run, busy }: StepProps) {
  const syn = study.synthesis;
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
      <section className="card grid content-start gap-3">
        <h2 className="text-lg font-bold">Final research report</h2>
        <p className="hint">A structured report in 12 sections: executive summary and recommendation, answers to each research question, a hypothesis scorecard, method and sample, every insight with evidence and next steps, an opportunity map, jobs to be done, the UI/UX audit, the primary research plan, limitations and a full evidence appendix.</p>
        <p className="hint">Numbers, quotes and sources come from the stored data. The model writes only the narrative, and every claim it makes must cite an insight id.</p>
        <button className="btn-primary" disabled={!!busy || !study.insights.length}
          onClick={() => run("Writing report", async () => setStudy(await call<Study>(`/api/studies/${study.id}/synthesis`, { method: "POST" })))}>
          {busy === "Writing report" ? "Writing report… (up to a minute)" : syn ? "Regenerate report narrative" : "Generate report"}
        </button>
        {!study.insights.length && <p className="hint">Run the analysis on the Insights step first.</p>}
        {syn && <p className="hint">Narrative written {new Date(syn.generatedAt).toLocaleString()} by {syn.model}.</p>}
        <Link className="btn-ghost" href={`/studies/${study.id}/report`}>Open full report (print or save as PDF)</Link>
        <a className="btn-ghost" href={`/api/studies/${study.id}/report`}>Download Markdown</a>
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
