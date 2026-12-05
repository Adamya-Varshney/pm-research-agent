"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { call, json, ago } from "./api";
import Health from "./Health";

interface Row { id: string; title: string; updatedAt: string }

const STEPS = [
  ["Brief", "AI drafts research questions, hypotheses and search terms. You approve them."],
  ["Collect", "Reddit via its official API, plus uploads from X, Facebook groups, surveys or interviews."],
  ["Insights", "Every post classified, themes scored by distinct authors, quotes verified word for word."],
  ["Primary kit", "Interview guide, screener and survey aimed at what the data can't answer."],
  ["UI audit", "A vision model checks your wireframes against the insights and usability heuristics."],
];

export default function Home() {
  const router = useRouter();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [title, setTitle] = useState("");
  const [problem, setProblem] = useState("");
  const [context, setContext] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => { call<Row[]>("/api/studies").then(setRows).catch(() => setRows([])); }, []);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      const s = await call<{ id: string }>("/api/studies", json("POST", { title, problemStatement: problem, context }));
      router.push(`/studies/${s.id}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-8">
      <section>
        <h1 className="max-w-3xl text-3xl font-extrabold tracking-tight sm:text-4xl">From a problem statement to evidence you can defend</h1>
        <p className="hint mt-3 max-w-2xl text-base">Every insight links to the real posts behind it. Every quote is checked against its source. Then your wireframes are audited against what users actually said.</p>
        <ol className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {STEPS.map(([t, d], i) => (
            <li key={t} className="rounded-xl border border-line bg-surface p-4">
              <span className="chip bg-accent-soft text-accent">Step {i + 1}</span>
              <h3 className="mt-2 font-bold">{t}</h3>
              <p className="hint mt-1">{d}</p>
            </li>
          ))}
        </ol>
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <form onSubmit={create} className="card grid gap-4">
          <h2 className="text-xl font-bold">New study</h2>
          <div>
            <label className="label" htmlFor="problem">Problem statement</label>
            <textarea id="problem" className="input min-h-28" required minLength={20} value={problem} onChange={(e) => setProblem(e.target.value)}
              placeholder="e.g. Freelance designers lose hours chasing late invoice payments and don't know which clients will pay late." />
          </div>
          <div>
            <label className="label" htmlFor="context">Context <span className="hint font-normal">(optional)</span></label>
            <textarea id="context" className="input min-h-20" value={context} onChange={(e) => setContext(e.target.value)}
              placeholder="Market, product stage, what you already know, what decision this research informs." />
          </div>
          <div>
            <label className="label" htmlFor="title">Study name <span className="hint font-normal">(optional)</span></label>
            <input id="title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Late payments for freelancers" />
          </div>
          {err && <p className="text-sm text-danger">{err}</p>}
          <div><button className="btn-primary" disabled={busy}>{busy ? "Creating…" : "Create study"}</button></div>
        </form>

        <div className="grid content-start gap-6">
          <Health />
          <div className="card">
            <h2 className="mb-3 text-base font-bold">Your studies</h2>
            {rows === null ? <p className="hint">Loading…</p> : rows.length === 0 ? <p className="hint">No studies yet. Create your first one.</p> : (
              <ul className="divide-y divide-line">
                {rows.map((r) => (
                  <li key={r.id}>
                    <Link href={`/studies/${r.id}`} className="flex items-baseline justify-between gap-3 py-2.5 hover:text-accent">
                      <span className="font-semibold">{r.title}</span>
                      <span className="hint shrink-0">{ago(r.updatedAt)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
