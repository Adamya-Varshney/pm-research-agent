"use client";
import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { isEvidence, type Study } from "@/lib/types";
import { call } from "./api";
import BriefStep from "./steps/BriefStep";
import CollectStep from "./steps/CollectStep";
import InsightsStep from "./steps/InsightsStep";
import KitStep from "./steps/KitStep";
import AuditStep from "./steps/AuditStep";
import ReportStep from "./steps/ReportStep";

export interface StepProps {
  study: Study;
  setStudy: (s: Study) => void;
  /** Run an async action with a busy label and error capture. */
  run: (label: string, fn: () => Promise<void>) => Promise<void>;
  busy: string;
  /** Update the busy label while an action runs (for progress). */
  status: (label: string) => void;
  go: (tab: Tab) => void;
}

const TABS = ["brief", "collect", "insights", "kit", "audit", "report"] as const;
export type Tab = (typeof TABS)[number];
const LABEL: Record<Tab, string> = { brief: "Brief", collect: "Collect", insights: "Insights", kit: "Primary kit", audit: "UI audit", report: "Report & log" };

function status(s: Study, t: Tab): "done" | "todo" {
  switch (t) {
    case "brief": return s.brief.approved ? "done" : "todo";
    case "collect": return s.posts.length ? "done" : "todo";
    case "insights": return s.insights.length ? "done" : "todo";
    case "kit": return s.kit ? "done" : "todo";
    case "audit": return s.audits.length ? "done" : "todo";
    default: return s.log.length ? "done" : "todo";
  }
}

export default function Workspace() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [study, setStudy] = useState<Study | null>(null);
  const [tab, setTab] = useState<Tab>("brief");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    call<Study>(`/api/studies/${id}`)
      .then((s) => {
        setStudy(s);
        setTab(!s.brief.approved ? "brief" : !s.posts.length ? "collect" : !s.insights.length ? "insights" : "insights");
      })
      .catch((e) => setErr(e.message));
  }, [id]);

  const run = useCallback(async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setErr("");
    try { await fn(); } catch (e) { setErr((e as Error).message); }
    setBusy("");
  }, []);

  if (!study) return <p className={err ? "text-danger" : "hint"}>{err || "Loading study…"}</p>;

  const props: StepProps = { study, setStudy, run, busy, status: setBusy, go: setTab };
  const relevant = study.classifications.filter(isEvidence).length;

  return (
    <div className="grid grid-cols-1 gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{study.title}</h1>
          <p className="hint mt-1">{study.posts.length} posts · {relevant} relevant · {study.insights.length} insights · {study.audits.length} audits</p>
        </div>
        <button className="btn-danger" disabled={!!busy} onClick={() => {
          if (!window.confirm || window.confirm("Delete this study and all its data?"))
            run("Deleting", async () => { await fetch(`/api/studies/${id}`, { method: "DELETE" }); router.push("/"); });
        }}>Delete study</button>
      </div>

      <nav className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0" aria-label="Study steps">
        <ol className="flex min-w-max gap-1 rounded-xl border border-line bg-surface p-1">
          {TABS.map((t, i) => {
            const on = t === tab;
            const done = status(study, t) === "done";
            return (
              <li key={t}>
                <button onClick={() => setTab(t)} aria-current={on ? "step" : undefined}
                  className={`flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-semibold transition ${on ? "bg-accent text-white" : "hover:bg-accent-soft"}`}>
                  <span className={`grid h-5 w-5 place-items-center rounded-full text-[11px] ${on ? "bg-white/25" : done ? "bg-ok text-white" : "bg-line"}`}>{done && !on ? "✓" : i + 1}</span>
                  {LABEL[t]}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {busy && (
        <div role="status" className="flex items-center gap-3 rounded-lg border border-accent bg-accent-soft px-4 py-3 text-sm font-semibold text-accent">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-accent border-t-transparent" />
          {busy}… this can take a minute or two.
        </div>
      )}
      {err && <div role="alert" className="rounded-lg border border-danger bg-danger-soft px-4 py-3 text-sm text-danger">{err}</div>}

      {/* Remount the form whenever the study is saved, so edits start from the latest brief. */}
      {tab === "brief" && <BriefStep key={study.updatedAt} {...props} />}
      {tab === "collect" && <CollectStep {...props} />}
      {tab === "insights" && <InsightsStep {...props} />}
      {tab === "kit" && <KitStep {...props} />}
      {tab === "audit" && <AuditStep {...props} />}
      {tab === "report" && <ReportStep {...props} />}
    </div>
  );
}
