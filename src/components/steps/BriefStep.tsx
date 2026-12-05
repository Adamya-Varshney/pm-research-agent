"use client";
import { useEffect, useState } from "react";
import type { Study } from "@/lib/types";
import type { StepProps } from "../Workspace";
import { call, json } from "../api";

const LISTS = [
  ["researchQuestions", "Research questions", "What must be true before investing?"],
  ["hypotheses", "Hypotheses", "Statements the data can support or refute."],
  ["searchQueries", "Search queries", "How users phrase the problem. Used for Reddit search."],
  ["subreddits", "Subreddits", "Without the r/ prefix. Leave empty to search all of Reddit."],
] as const;
type ListKey = (typeof LISTS)[number][0];

export default function BriefStep({ study, setStudy, run, busy, go }: StepProps) {
  const b = study.brief;
  const [problem, setProblem] = useState(b.problemStatement);
  const [context, setContext] = useState(b.context);
  const [target, setTarget] = useState(b.targetUsers);
  const [lists, setLists] = useState<Record<ListKey, string>>(() => toText(study));
  useEffect(() => { setTarget(study.brief.targetUsers); setLists(toText(study)); }, [study]);

  const drafted = b.researchQuestions.length > 0;
  const payload = (approved?: boolean) => ({
    brief: {
      problemStatement: problem, context, targetUsers: target,
      ...Object.fromEntries(LISTS.map(([k]) => [k, lists[k].split("\n")])),
      ...(approved === undefined ? {} : { approved }),
    },
  });

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      <section className="card grid content-start gap-4">
        <div>
          <h2 className="text-lg font-bold">The problem</h2>
          <p className="hint">The agent plans the research from this. Be specific about who and what.</p>
        </div>
        <div>
          <label className="label" htmlFor="ps">Problem statement</label>
          <textarea id="ps" className="input min-h-32" value={problem} onChange={(e) => setProblem(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="ctx">Context</label>
          <textarea id="ctx" className="input min-h-24" value={context} onChange={(e) => setContext(e.target.value)} />
        </div>
        <button className="btn-primary" disabled={!!busy} onClick={() => run(drafted ? "Redrafting the brief" : "Drafting the brief", async () => {
          await call<Study>(`/api/studies/${study.id}`, json("PATCH", { brief: { problemStatement: problem, context } }));
          setStudy(await call<Study>(`/api/studies/${study.id}/brief`, { method: "POST" }));
        })}>{drafted ? "Redraft brief with AI" : "Draft brief with AI"}</button>
      </section>

      <section className="card grid content-start gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">Research brief</h2>
            <p className="hint">Edit anything, one item per line. Collection starts only after you approve.</p>
          </div>
          {b.approved ? <span className="chip bg-ok-soft text-ok">Approved</span> : drafted ? <span className="chip bg-warn-soft text-warn">Needs approval</span> : null}
        </div>
        {!drafted ? (
          <p className="rounded-lg border border-dashed border-line p-6 text-center hint">Draft the brief to see research questions, hypotheses and search terms here.</p>
        ) : (
          <>
            <div>
              <label className="label" htmlFor="tu">Target users</label>
              <textarea id="tu" className="input min-h-16" value={target} onChange={(e) => setTarget(e.target.value)} />
            </div>
            {LISTS.map(([k, label, hint]) => (
              <div key={k}>
                <label className="label" htmlFor={k}>{label} <span className="hint font-normal">· {hint}</span></label>
                <textarea id={k} className="input min-h-24 font-mono text-sm" value={lists[k]} onChange={(e) => setLists({ ...lists, [k]: e.target.value })} />
              </div>
            ))}
            <div className="flex flex-wrap gap-3">
              <button className="btn-ghost" disabled={!!busy} onClick={() => run("Saving", async () => {
                setStudy(await call<Study>(`/api/studies/${study.id}`, json("PATCH", payload())));
              })}>Save changes</button>
              {b.approved ? (
                <button className="btn-ghost" disabled={!!busy} onClick={() => run("Saving", async () => {
                  setStudy(await call<Study>(`/api/studies/${study.id}`, json("PATCH", payload(false))));
                })}>Unapprove to edit</button>
              ) : (
                <button className="btn-primary" disabled={!!busy} onClick={() => run("Approving", async () => {
                  setStudy(await call<Study>(`/api/studies/${study.id}`, json("PATCH", payload(true))));
                  go("collect");
                })}>Approve and continue</button>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
}

function toText(s: Study): Record<ListKey, string> {
  return Object.fromEntries(LISTS.map(([k]) => [k, s.brief[k].join("\n")])) as Record<ListKey, string>;
}
