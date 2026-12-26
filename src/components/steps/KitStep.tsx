"use client";
import type { Study } from "@/lib/types";
import type { StepProps } from "../Workspace";
import { call } from "../api";

const TYPE: Record<string, string> = { single_choice: "Single choice", multi_choice: "Multiple choice", scale_1_5: "Scale 1–5", open: "Open text" };

export default function KitStep({ study, setStudy, run, busy, go }: StepProps) {
  const k = study.kit;
  return (
    <div className="grid grid-cols-1 gap-6">
      <section className="card flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <h2 className="text-lg font-bold">Primary research kit</h2>
          <p className="hint">Scraped posts are secondary research. This kit plans the primary research: interviews and a survey aimed at what the posts can&apos;t tell you, such as how often the problem happens and what people pay. Upload transcripts or survey answers in Collect (source: Interview or Survey) and re-run the analysis to fold them in.</p>
        </div>
        <button className="btn-primary" disabled={!!busy} onClick={() => run("Building the research kit", async () => {
          setStudy(await call<Study>(`/api/studies/${study.id}/kit`, { method: "POST" }));
        })}>{k ? "Rebuild kit" : "Build kit"}</button>
      </section>
      {!study.insights.length && !k && <p className="hint">Tip: build it after the analysis, so it targets the gaps in your evidence.</p>}
      {k && (
        <>
          <section className="card">
            <h3 className="mb-2 font-bold">What the evidence can&apos;t answer yet</h3>
            <ul className="list-disc space-y-1 pl-5">{k.gaps.map((g) => <li key={g}>{g}</li>)}</ul>
          </section>
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <section className="card">
              <h3 className="font-bold">Interview guide</h3>
              <p className="hint mb-3">Ask about past behaviour, not hypothetical futures (The Mom Test).</p>
              {k.interviewGuide.map((s) => (
                <div key={s.section} className="mb-4">
                  <h4 className="text-sm font-bold text-accent">{s.section}</h4>
                  <ol className="mt-1 list-decimal space-y-1 pl-5">{s.questions.map((q) => <li key={q}>{q}</li>)}</ol>
                </div>
              ))}
            </section>
            <div className="grid content-start gap-6">
              <section className="card">
                <h3 className="mb-2 font-bold">Screener</h3>
                <ol className="list-decimal space-y-1 pl-5">{k.screener.map((q) => <li key={q}>{q}</li>)}</ol>
              </section>
              <section className="card">
                <h3 className="mb-2 font-bold">Survey</h3>
                <ol className="list-decimal space-y-3 pl-5">
                  {k.survey.map((q) => (
                    <li key={q.question}>
                      {q.question} <span className="chip ml-1 bg-bg text-muted">{TYPE[q.type]}</span>
                      {q.options.length > 0 && <div className="hint mt-1">{q.options.join(" · ")}</div>}
                    </li>
                  ))}
                </ol>
              </section>
            </div>
          </div>
          <div><button className="btn-ghost" onClick={() => go("collect")}>Upload interview or survey results →</button></div>
        </>
      )}
    </div>
  );
}
