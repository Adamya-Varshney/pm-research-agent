"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { SOURCES, SOURCE_LABELS, type Source, type Study } from "@/lib/types";
import type { StepProps } from "../Workspace";
import { call, json } from "../api";

const UPLOAD_SOURCES: Source[] = ["x", "facebook_group", "interview", "survey", "reddit", "other"];

export default function CollectStep({ study, setStudy, run, busy, go }: StepProps) {
  const [reddit, setReddit] = useState<boolean | null>(null);
  const [x, setX] = useState<{ ok: boolean; price: number } | null>(null);
  const [xPerQuery, setXPerQuery] = useState(25);
  const [xMax, setXMax] = useState(200);
  const [xReplies, setXReplies] = useState(false);
  const [xNoLinks, setXNoLinks] = useState(true);
  const [timeframe, setTimeframe] = useState("year");
  const [perQuery, setPerQuery] = useState(15);
  const [threads, setThreads] = useState(12);
  const [source, setSource] = useState<Source>("x");
  const [channel, setChannel] = useState("");
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    call<{ redditConfigured: boolean; xConfigured: boolean; xPricePerPost: number }>("/api/health")
      .then((h) => { setReddit(h.redditConfigured); setX({ ok: h.xConfigured, price: h.xPricePerPost }); })
      .catch(() => { setReddit(false); setX({ ok: false, price: 0.005 }); });
  }, []);
  const xReads = Math.min(xMax, study.brief.searchQueries.length * xPerQuery);

  const counts = useMemo(() => {
    const m = new Map<Source, number>();
    study.posts.forEach((p) => m.set(p.source, (m.get(p.source) ?? 0) + 1));
    return SOURCES.filter((s) => m.get(s)).map((s) => [s, m.get(s)!] as const);
  }, [study.posts]);
  const max = Math.max(1, ...counts.map(([, n]) => n));
  const approved = study.brief.approved;
  const recent = [...study.posts].reverse().slice(0, 40);

  return (
    <div className="grid grid-cols-1 gap-6">
      {!approved && (
        <div className="rounded-lg border border-warn bg-warn-soft px-4 py-3 text-sm text-warn">
          Approve the research brief first. <button className="font-semibold underline" onClick={() => go("brief")}>Go to the brief</button>
        </div>
      )}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="card grid content-start gap-4">
          <div>
            <h2 className="text-lg font-bold">X</h2>
            <p className="hint">Searches posts from the last 7 days with the brief&apos;s {study.brief.searchQueries.length} {study.brief.searchQueries.length === 1 ? "query" : "queries"}, without retweets or ads. Uses X&apos;s official API, which charges per post read, so every run has a hard cap.</p>
          </div>
          {x && !x.ok && (
            <p className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn wrap-anywhere">X isn&apos;t configured. Set X_BEARER_TOKEN (see README), or upload exports instead.</p>
          )}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div>
              <label className="label" htmlFor="xpq">Posts / query</label>
              <input id="xpq" type="number" min={10} max={500} step={10} className="input" value={xPerQuery} onChange={(e) => setXPerQuery(+e.target.value)} />
            </div>
            <div>
              <label className="label" htmlFor="xmax">Cap per run</label>
              <input id="xmax" type="number" min={10} max={1000} step={10} className="input" value={xMax} onChange={(e) => setXMax(+e.target.value)} />
            </div>
            <label className="col-span-2 flex items-center gap-2 self-end pb-2 text-sm sm:col-span-1">
              <input type="checkbox" checked={xReplies} onChange={(e) => setXReplies(e.target.checked)} /> Include replies
            </label>
            <label className="col-span-2 flex items-center gap-2 text-sm sm:col-span-3">
              <input type="checkbox" checked={xNoLinks} onChange={(e) => setXNoLinks(e.target.checked)} /> Skip posts with links <span className="hint">(cuts some promotion before you pay for it; the analysis step removes the rest)</span>
            </label>
          </div>
          <p className="hint">Up to {xReads} posts read, about <b className="text-ink">${(xReads * (x?.price ?? 0.005)).toFixed(2)}</b> at ${(x?.price ?? 0.005).toFixed(3)} per post. Check X&apos;s current price in its Developer Console.</p>
          <button className="btn-primary" disabled={!!busy || !approved || !x?.ok} onClick={() => run("Collecting from X", async () => {
            const r = await call<{ study: Study; read: number; fetched: number; added: number; duplicates: number; cost: number }>(`/api/studies/${study.id}/x`, json("POST", { postsPerQuery: xPerQuery, maxPosts: xMax, includeReplies: xReplies, excludeLinks: xNoLinks }));
            setStudy(r.study);
            setNote(`X: ${r.read} posts read (about $${r.cost.toFixed(2)}), ${r.added} added, ${r.duplicates} duplicates skipped.`);
          })}>Collect from X</button>
        </section>

        <section className="card grid content-start gap-4">
          <div>
            <h2 className="text-lg font-bold">Reddit</h2>
            <p className="hint">Searches with the brief&apos;s {study.brief.searchQueries.length} {study.brief.searchQueries.length === 1 ? "query" : "queries"} in {study.brief.subreddits.length ? `${study.brief.subreddits.length} subreddits` : "all of Reddit"}, then reads top comments on the busiest threads. Uses the official API only.</p>
          </div>
          {reddit === false && (
            <p className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn wrap-anywhere">Reddit isn&apos;t configured. Set REDDIT_CLIENT_ID and REDDIT_CLIENT_SECRET (see README), or upload exports instead.</p>
          )}
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="label" htmlFor="tf">Timeframe</label>
              <select id="tf" className="input" value={timeframe} onChange={(e) => setTimeframe(e.target.value)}>
                <option value="month">Past month</option><option value="year">Past year</option><option value="all">All time</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="pq">Posts / query</label>
              <input id="pq" type="number" min={5} max={100} className="input" value={perQuery} onChange={(e) => setPerQuery(+e.target.value)} />
            </div>
            <div>
              <label className="label" htmlFor="th">Threads read</label>
              <input id="th" type="number" min={0} max={50} className="input" value={threads} onChange={(e) => setThreads(+e.target.value)} />
            </div>
          </div>
          <p className="hint">Roughly {study.brief.searchQueries.length * Math.max(1, study.brief.subreddits.length) + threads} API requests, well under Reddit&apos;s free-tier limit.</p>
          <button className="btn-primary" disabled={!!busy || !approved || !reddit} onClick={() => run("Collecting from Reddit", async () => {
            const r = await call<{ study: Study; fetched: number; added: number; duplicates: number }>(`/api/studies/${study.id}/reddit`, json("POST", { timeframe, postsPerQuery: perQuery, threadsWithComments: threads }));
            setStudy(r.study);
            setNote(`Reddit: ${r.fetched} fetched, ${r.added} added, ${r.duplicates} duplicates skipped.`);
          })}>Collect from Reddit</button>
        </section>

        <section className="card grid content-start gap-4 lg:col-span-2">
          <div>
            <h2 className="text-lg font-bold">Upload or paste</h2>
            <p className="hint">For Facebook groups (no API exists) and older X posts, use exports you&apos;re allowed to use or paste posts by hand; this app never scrapes. Also for survey answers and interview notes: start each quote with the participant, like <code>P1:</code>, so one person&apos;s ten quotes count as one person.</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="src">Source</label>
              <select id="src" className="input" value={source} onChange={(e) => setSource(e.target.value as Source)}>
                {UPLOAD_SOURCES.map((s) => <option key={s} value={s}>{SOURCE_LABELS[s]}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="ch">Channel <span className="hint font-normal">(optional)</span></label>
              <input id="ch" className="input" value={channel} onChange={(e) => setChannel(e.target.value)} placeholder="e.g. Indie Makers group" />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="file">File <span className="hint font-normal">· CSV, JSON or JSON Lines (Reddit, X and Facebook exports are recognised), or .txt</span></label>
            <input id="file" ref={fileRef} type="file" accept=".csv,.json,.jsonl,.ndjson,.txt" className="input text-sm" />
          </div>
          <div>
            <label className="label" htmlFor="paste">…or paste posts <span className="hint font-normal">· separate posts with a blank line</span></label>
            <textarea id="paste" className="input min-h-24" value={text} onChange={(e) => setText(e.target.value)} />
          </div>
          <button className="btn-primary" disabled={!!busy} onClick={() => run("Importing", async () => {
            const fd = new FormData();
            fd.set("source", source);
            fd.set("channel", channel);
            const f = fileRef.current?.files?.[0];
            if (f) fd.set("file", f); else fd.set("text", text);
            const r = await call<{ study: Study; added: number; duplicates: number }>(`/api/studies/${study.id}/upload`, { method: "POST", body: fd });
            setStudy(r.study);
            setText("");
            if (fileRef.current) fileRef.current.value = "";
            setNote(`${SOURCE_LABELS[source]}: ${r.added} added, ${r.duplicates} duplicates skipped.`);
          })}>Import</button>
        </section>
      </div>

      {note && <p className="rounded-lg bg-ok-soft px-4 py-3 text-sm text-ok">{note}</p>}

      <section className="card">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold">Collected: {study.posts.length} posts</h2>
          {study.posts.length > 0 && <button className="btn-primary" onClick={() => go("insights")}>Analyze insights →</button>}
        </div>
        {counts.length === 0 ? <p className="hint">Nothing collected yet.</p> : (
          <ul className="mb-6 grid gap-2">
            {counts.map(([s, n]) => (
              <li key={s} className="grid grid-cols-[8rem_minmax(0,1fr)_3rem_auto] items-center gap-3 text-sm">
                <span className="font-semibold">{SOURCE_LABELS[s]}</span>
                <span className="h-3 overflow-hidden rounded bg-bg"><span className="block h-full rounded bg-accent" style={{ width: `${(n / max) * 100}%` }} /></span>
                <span className="text-right font-semibold tabular-nums">{n}</span>
                <button className="text-xs text-muted underline hover:text-danger" disabled={!!busy} onClick={() => run("Removing", async () => {
                  setStudy(await call<Study>(`/api/studies/${study.id}/posts?source=${s}`, { method: "DELETE" }));
                })}>remove</button>
              </li>
            ))}
          </ul>
        )}
        {recent.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-line text-left"><th className="py-2 pr-3">Source</th><th className="py-2 pr-3">Post</th><th className="py-2">Date</th></tr></thead>
              <tbody>
                {recent.map((p) => (
                  <tr key={p.id} className="border-b border-line align-top">
                    <td className="py-2 pr-3 whitespace-nowrap">{SOURCE_LABELS[p.source]}<br /><span className="hint">{p.channel}</span></td>
                    <td className="py-2 pr-3">
                      {p.title && <b>{p.title}<br /></b>}
                      <span className="text-muted">{p.text.slice(0, 220)}{p.text.length > 220 ? "…" : ""}</span>
                      {p.url && <> <a className="text-accent underline" href={p.url} target="_blank" rel="noreferrer">source</a></>}
                    </td>
                    <td className="py-2 whitespace-nowrap text-muted">{p.createdAt?.slice(0, 10) ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {study.posts.length > recent.length && <p className="hint mt-2">Showing the latest {recent.length}.</p>}
          </div>
        )}
      </section>
    </div>
  );
}
