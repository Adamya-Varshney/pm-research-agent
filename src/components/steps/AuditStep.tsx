"use client";
import { useRef, useState } from "react";
import type { Audit, Study } from "@/lib/types";
import type { StepProps } from "../Workspace";
import { call } from "../api";

const SEV: Record<number, [string, string]> = {
  4: ["Blocker", "bg-danger text-white"],
  3: ["Major", "bg-danger-soft text-danger"],
  2: ["Minor", "bg-warn-soft text-warn"],
  1: ["Cosmetic", "bg-bg text-muted"],
};
const COV: Record<string, [string, string]> = {
  addressed: ["Addressed", "bg-ok-soft text-ok"],
  partially: ["Partially", "bg-warn-soft text-warn"],
  missing: ["Missing", "bg-danger-soft text-danger"],
};

export default function AuditStep({ study, setStudy, run, busy, go }: StepProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [preview, setPreview] = useState("");

  return (
    <div className="grid grid-cols-1 gap-6">
      <section className="card grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="grid content-start gap-3">
          <div>
            <h2 className="text-lg font-bold">Research-grounded UI/UX audit</h2>
            <p className="hint">Upload a wireframe, mockup or screenshot. A vision model checks it against Nielsen&apos;s usability heuristics and against your top insights: which user pains does this screen address, and which does it miss?</p>
          </div>
          {!study.insights.length && (
            <p className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
              No insights yet, so the audit will use heuristics only. <button className="font-semibold underline" onClick={() => go("insights")}>Run the analysis first</button> for research coverage.
            </p>
          )}
          <div>
            <label className="label" htmlFor="img">Image <span className="hint font-normal">· PNG, JPEG or WebP, up to 8 MB</span></label>
            <input id="img" ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="input text-sm" onChange={(e) => {
              const f = e.target.files?.[0];
              setPreview(f ? URL.createObjectURL(f) : "");
              if (f && !name) setName(f.name.replace(/\.[^.]+$/, ""));
            }} />
          </div>
          <div>
            <label className="label" htmlFor="nm">Screen name</label>
            <input id="nm" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Invoice dashboard" />
          </div>
          <div>
            <button className="btn-primary" disabled={!!busy || !preview} onClick={() => run("Auditing the screen", async () => {
              const f = fileRef.current?.files?.[0];
              if (!f) throw new Error("Choose an image first.");
              const fd = new FormData();
              fd.set("image", f);
              fd.set("name", name);
              setStudy(await call<Study>(`/api/studies/${study.id}/audit`, { method: "POST", body: fd }));
              setPreview("");
              setName("");
              if (fileRef.current) fileRef.current.value = "";
            })}>Run audit</button>
          </div>
        </div>
        <div className="grid min-h-48 place-items-center overflow-hidden rounded-lg border border-dashed border-line bg-bg">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element -- a local blob: preview, which next/image cannot optimise
            <img src={preview} alt="Selected screen" className="max-h-80 w-auto object-contain" />
          ) : <span className="hint">Preview</span>}
        </div>
      </section>

      {study.audits.map((a) => <AuditCard key={a.id} a={a} study={study} setStudy={setStudy} run={run} busy={busy} />)}
    </div>
  );
}

function AuditCard({ a, study, setStudy, run, busy }: { a: Audit } & Pick<StepProps, "study" | "setStudy" | "run" | "busy">) {
  const insights = new Map(study.insights.map((i) => [i.id, i]));
  const counts = [4, 3, 2, 1].map((s) => [s, a.findings.filter((f) => f.severity === s).length] as const);
  const covered = a.coverage.filter((c) => c.status === "addressed").length;
  return (
    <article className="card grid gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">{a.imageName}</h2>
          <p className="hint">Audited {new Date(a.createdAt).toLocaleString()} with {a.model}</p>
        </div>
        <button className="btn-danger" disabled={!!busy} onClick={() => run("Removing audit", async () => {
          setStudy(await call<Study>(`/api/studies/${study.id}/audit?auditId=${a.id}`, { method: "DELETE" }));
        })}>Remove</button>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className="grid content-start gap-4">
          <a href={`/api/studies/${study.id}/image?file=${a.imageFile}`} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border border-line bg-bg">
            {/* eslint-disable-next-line @next/next/no-img-element -- served by our own API route, already sized for display */}
            <img src={`/api/studies/${study.id}/image?file=${a.imageFile}`} alt={a.imageName} className="mx-auto max-h-[28rem] w-auto object-contain" />
          </a>
          <p>{a.screenSummary}</p>
          {a.components.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer font-semibold">{a.components.length} components detected</summary>
              <ul className="mt-2 grid gap-1">{a.components.map((c) => <li key={c.name}><b>{c.name}</b>: <span className="text-muted">{c.purpose}</span></li>)}</ul>
            </details>
          )}
        </div>

        <div className="grid content-start gap-5">
          <div className="grid grid-cols-4 gap-2">
            {counts.map(([s, n]) => (
              <div key={s} className={`rounded-lg p-2.5 text-center ${SEV[s][1]}`}>
                <div className="text-2xl font-extrabold tabular-nums">{n}</div>
                <div className="text-xs font-semibold">{SEV[s][0]}</div>
              </div>
            ))}
          </div>

          {a.coverage.length > 0 && (
            <div>
              <h3 className="mb-2 font-bold">Research coverage <span className="hint font-normal">· {covered} of {a.coverage.length} insights addressed</span></h3>
              <ul className="grid gap-2">
                {a.coverage.map((c) => (
                  <li key={c.insightId} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 text-sm">
                    <span className={`chip self-start ${COV[c.status][1]}`}>{COV[c.status][0]}</span>
                    <span><b>{c.insightId}. {insights.get(c.insightId)?.title ?? ""}</b><br /><span className="text-muted">{c.note}</span></span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <h3 className="mb-2 font-bold">Findings</h3>
            {a.findings.length === 0 ? <p className="hint">No issues found.</p> : (
              <ol className="grid gap-3">
                {a.findings.map((f, idx) => (
                  <li key={idx} className="rounded-lg border border-line p-3 text-sm">
                    <div className="mb-1 flex flex-wrap items-center gap-2">
                      <span className={`chip ${SEV[f.severity][1]}`}>{SEV[f.severity][0]}</span>
                      <b className="text-[15px]">{f.title}</b>
                    </div>
                    <p className="hint">{f.heuristic} · {f.location}</p>
                    <p className="mt-1">{f.issue}</p>
                    <p className="mt-1"><b>Fix:</b> {f.recommendation}</p>
                    {f.evidenceInsightIds.length > 0 && (
                      <p className="mt-1 text-accent">Backed by research: {f.evidenceInsightIds.map((id) => `${id} ${insights.get(id)?.title ?? ""}`).join("; ")}</p>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
