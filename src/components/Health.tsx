"use client";
import { useEffect, useState } from "react";
import { call } from "./api";

interface Probe { ok: boolean; ms: number; error?: string }
interface H {
  ollamaHost: string; textModel: string; visionModel: string; ollamaKeyInEnv: boolean; redditConfigured: boolean; xConfigured?: boolean;
  text?: Probe; vision?: Probe;
}

function Dot({ state }: { state: "ok" | "bad" | "unknown" }) {
  const c = state === "ok" ? "bg-ok" : state === "bad" ? "bg-danger" : "bg-line";
  return <span className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${c}`} />;
}

/** Connection status for the LLM and Reddit, with an on-demand live test. */
export default function Health({ compact = false }: { compact?: boolean }) {
  const [h, setH] = useState<H | null>(null);
  const [testing, setTesting] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    call<H>("/api/health").then(setH).catch((e) => setErr(e.message));
  }, []);

  async function test() {
    setTesting(true);
    setErr("");
    try { setH(await call<H>("/api/health?probe=1")); } catch (e) { setErr((e as Error).message); }
    setTesting(false);
  }

  if (!h) return <div className="hint">{err || "Checking connections…"}</div>;
  const st = (p?: Probe) => (p ? (p.ok ? "ok" : "bad") : "unknown") as "ok" | "bad" | "unknown";
  const rows = [
    { name: "Text model", value: h.textModel, state: st(h.text), note: h.text ? (h.text.ok ? `${(h.text.ms / 1000).toFixed(1)}s round trip` : h.text.error) : "not tested" },
    { name: "Vision model", value: h.visionModel, state: st(h.vision), note: h.vision ? (h.vision.ok ? `${(h.vision.ms / 1000).toFixed(1)}s round trip` : h.vision.error) : "not tested" },
    { name: "Reddit API", value: h.redditConfigured ? "credentials set" : "not configured", state: (h.redditConfigured ? "ok" : "bad") as "ok" | "bad", note: h.redditConfigured ? "app-only OAuth" : "uploads still work" },
    { name: "X API", value: h.xConfigured ? "bearer token set" : "not configured", state: (h.xConfigured ? "ok" : "bad") as "ok" | "bad", note: h.xConfigured ? "recent search, pay-per-use" : "uploads still work" },
  ];
  return (
    <div className={compact ? "" : "card"}>
      {!compact && <h2 className="mb-1 text-base font-bold">Connections</h2>}
      {!compact && <p className="hint mb-3">Models run on {h.ollamaHost.replace(/^https?:\/\//, "")}</p>}
      <ul className="grid gap-2.5 text-sm">
        {rows.map((r) => (
          <li key={r.name} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2.5">
            <span className="pt-1.5"><Dot state={r.state} /></span>
            <span><b>{r.name}</b> · <span className="font-mono text-[13px]">{r.value}</span><br /><span className="hint break-words">{r.note}</span></span>
          </li>
        ))}
      </ul>
      <button className="btn-ghost mt-4 w-full" onClick={test} disabled={testing}>{testing ? "Testing…" : "Test model connection"}</button>
      {err && <p className="mt-2 text-sm text-danger">{err}</p>}
    </div>
  );
}
