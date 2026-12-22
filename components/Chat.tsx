"use client";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import type { AgentResult, Message } from "@/lib/agent";
import { IDENTITY } from "@/lib/identity";

type Decision = "approved" | "rejected";
type Turn = { question: string; result: AgentResult | null; decisionNote?: string };

// On-screen text is Spanish; code identifiers are English.
const DECISION_LABEL: Record<Decision, string> = { approved: "Aprobada", rejected: "Rechazada" };
const FIELD_LABEL: Record<string, string> = { propose_alert: "Alerta propuesta", threshold_pct: "umbral de caída (%)", reference_drop: "caída de referencia" };
const label = (key: string) => FIELD_LABEL[key] ?? key.replaceAll("_", " ");
const usd = (n: number) => `US$${n.toFixed(4)}`;

function Avatar({ size }: { size: number }) {
  return IDENTITY.image ? (
    <Image src={IDENTITY.image} alt="" width={size} height={size} style={{ width: size, height: size }} className="object-contain" priority />
  ) : (
    <span aria-hidden style={{ width: size, height: size }} className="grid place-items-center rounded-full bg-brand font-bold text-white">{IDENTITY.name[0]}</span>
  );
}

export function Chat({ examples }: { examples: string[] }) {
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [deep, setDeep] = useState(false);
  const loading = turns.at(-1)?.result === null;
  const done = turns.flatMap((t) => (t.result ? [t.result] : []));
  const scroller = useRef<HTMLDivElement>(null);

  // Like a messaging app: always show the latest message.
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [turns, open]);

  // The dashboard can hand a question to the chat (e.g. "Avísame si se repite"); it opens the panel.
  const sendRef = useRef<(q: string) => void>(() => {});
  useEffect(() => {
    const onAsk = (e: Event) => {
      setOpen(true);
      sendRef.current((e as CustomEvent<string>).detail);
    };
    window.addEventListener("assistant:ask", onAsk);
    return () => window.removeEventListener("assistant:ask", onAsk);
  }, []);

  async function send(question: string) {
    if (!question.trim() || loading) return;
    const history: Message[] = turns.slice(-3).flatMap((t) =>
      t.result?.ok ? [{ role: "user" as const, content: t.question }, { role: "assistant" as const, content: t.result.text }] : [],
    );
    setInput("");
    setTurns((ts) => [...ts, { question, result: null }]);
    let result: AgentResult;
    try {
      const r = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: [...history, { role: "user", content: question }], deep }),
      });
      result = await r.json();
    } catch {
      result = { ok: false, error: "No hubo conexión con el servidor. Intenta de nuevo." } as AgentResult;
    }
    setTurns((ts) => ts.map((t, i) => (i === ts.length - 1 ? { ...t, result } : t)));
  }

  useEffect(() => {
    sendRef.current = send;
  });

  async function decide(i: number, decision: Decision) {
    const r = turns[i].result;
    if (!r?.ok) return;
    const note = (text: string) => setTurns((ts) => ts.map((t, j) => (j === i ? { ...t, decisionNote: text } : t)));
    const time = new Date().toLocaleTimeString("es-CO", { hour12: false });
    const prefix = `${DECISION_LABEL[decision]} a las ${time}.`;
    note(`${prefix} Registrando…`);
    // Only say what really happened.
    let detail = "No se pudo registrar en el servidor.";
    try {
      const x = await fetch("/api/decision", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ traceId: r.trace.id, decision, escalation: r.escalation, proposals: r.proposals }),
      });
      if (x.ok) {
        const { saved, notified } = (await x.json()) as { saved: boolean; notified: boolean };
        const notice = notified ? (r.escalation ? "Se avisó a la persona responsable." : "Se envió la regla por Telegram a la persona responsable.") : r.escalation && decision === "approved" ? "No se pudo avisar a nadie." : "";
        detail = `${notice} ${saved ? "Quedó en el historial." : "Solo queda en esta sesión."}`.trim();
      }
    } catch {}
    note(`${prefix} ${detail}`);
  }

  return (
    <>
      {open && (
        <section
          aria-label={`Chat con ${IDENTITY.name}`}
          className="fixed inset-x-3 bottom-24 z-50 flex max-h-[min(640px,calc(100dvh-7rem))] flex-col overflow-hidden rounded-3xl border border-line bg-white text-ink shadow-2xl sm:inset-x-auto sm:right-6 sm:w-[420px]"
        >
          <header className="flex items-center gap-3 bg-ink px-4 py-3 text-white">
            <span className="rounded-full bg-white p-0.5"><Avatar size={40} /></span>
            <div className="min-w-0 flex-1">
              <h2 className="font-bold leading-tight">{IDENTITY.name}</h2>
              <p className="truncate text-sm text-white/70">{loading ? "Consultando los datos…" : IDENTITY.tagline}</p>
            </div>
            <button onClick={() => setOpen(false)} aria-label="Cerrar chat" className="grid size-9 place-items-center rounded-full text-xl hover:bg-white/10">×</button>
          </header>

          <div ref={scroller} aria-live="polite" className="no-scrollbar flex min-h-[260px] flex-1 flex-col gap-3 overflow-y-auto bg-canvas px-4 py-4">
            {turns.length === 0 && (
              <>
                <p className="max-w-[85%] rounded-2xl rounded-tl-sm bg-white px-4 py-2 shadow-sm">
                  ¡Hola! Soy {IDENTITY.name}. Pregúntame sobre la disponibilidad de tiendas y te respondo con los datos del dashboard.
                </p>
                <div className="flex flex-wrap gap-2">
                  {examples.map((e) => (
                    <button key={e} onClick={() => send(e)} className="rounded-full border border-brand/40 bg-white px-3 py-1.5 text-sm text-brand-dark hover:bg-brand-soft">
                      {e}
                    </button>
                  ))}
                </div>
              </>
            )}

            {turns.map(({ question, result, decisionNote }, i) => (
              <article key={i} className="flex flex-col gap-2">
                <p className="max-w-[85%] self-end rounded-2xl rounded-tr-sm bg-brand px-4 py-2 text-white shadow-sm">{question}</p>
                {!result && <p className="max-w-[85%] rounded-2xl rounded-tl-sm bg-white px-4 py-2 text-muted shadow-sm">Escribiendo…</p>}
                {result && !result.ok && <p role="alert" className="max-w-[85%] rounded-2xl rounded-tl-sm bg-red-50 px-4 py-2 text-red-800">{result.error}</p>}
                {result?.ok && (
                  <div className="flex max-w-[92%] flex-col gap-2 rounded-2xl rounded-tl-sm bg-white px-4 py-3 shadow-sm">
                    <p className="whitespace-pre-wrap">{result.text}</p>
                    {result.trace.unsupportedNumbers.length > 0 && (
                      <p className="rounded-xl bg-amber-50 p-2 text-sm text-amber-900">
                        No pude confirmar estas cifras con los datos: {result.trace.unsupportedNumbers.join(", ")}. Revísalas antes de usarlas.
                      </p>
                    )}
                    {(result.proposals.length > 0 || result.escalation) && (
                      <div className="rounded-xl border border-brand/50 p-3 text-sm">
                        <p className="font-semibold">{result.escalation ? "Pasar a una persona" : "Acción propuesta"}</p>
                        {result.escalation && <p>{result.escalation.reason}: {result.escalation.summary}</p>}
                        {result.proposals.map((p, j) => (
                          <p key={j}>{label(p.tool)}: {Object.entries((p.data ?? {}) as object).map(([k, v]) => `${label(k)} ${v}`).join(", ")}</p>
                        ))}
                        {decisionNote ? (
                          <p className="mt-2 text-muted">{decisionNote}</p>
                        ) : (
                          <div className="mt-2 flex gap-2">
                            <button onClick={() => decide(i, "approved")} className="rounded-lg bg-brand px-3 py-1.5 font-semibold text-white hover:bg-brand-dark">Aprobar</button>
                            <button onClick={() => decide(i, "rejected")} className="rounded-lg border border-line px-3 py-1.5">Rechazar</button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
                {result?.trace && (
                  <details className="max-w-[92%] text-xs text-muted">
                    <summary className="cursor-pointer">Ver de dónde sale</summary>
                    <ul className="mt-1 list-disc pl-5">
                      {result.trace.steps.map((s, j) => (
                        <li key={j}>{s.tool} {JSON.stringify(s.args)} · {s.ms} ms · {s.ok ? "bien" : "falló"}</li>
                      ))}
                      {result.trace.failedAttempts.map((f, j) => <li key={`f${j}`}>{f.role} no respondió: {f.reason}</li>)}
                      <li>{result.trace.role ?? "Ningún modelo respondió"} · {(result.trace.ms / 1000).toFixed(1)} s · {usd(result.trace.costUsd)} estimados</li>
                      <li className="break-all">Id {result.trace.id}</li>
                    </ul>
                  </details>
                )}
              </article>
            ))}
          </div>

          <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="flex flex-col gap-2 border-t border-line bg-white px-3 py-3">
            <div className="flex gap-2">
              <input value={input} onChange={(e) => setInput(e.target.value)} maxLength={2000} aria-label="Tu pregunta" placeholder="Escribe tu pregunta…" className="min-w-0 flex-1 rounded-full border border-line bg-canvas px-4 py-2.5 outline-none focus:border-brand" />
              <button disabled={loading || !input.trim()} aria-label="Enviar" className="grid size-11 place-items-center rounded-full bg-brand text-lg text-white disabled:opacity-40">➤</button>
            </div>
            <div className="flex items-center justify-between px-1 text-xs text-muted">
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={deep} onChange={(e) => setDeep(e.target.checked)} /> Analizar a fondo
              </label>
              {done.length > 0 && <span>{done.length} {done.length === 1 ? "pregunta" : "preguntas"} · {usd(done.reduce((s, r) => s + (r.trace?.costUsd ?? 0), 0))}</span>}
            </div>
          </form>
        </section>
      )}

      <button
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? `Cerrar chat con ${IDENTITY.name}` : `Abrir chat con ${IDENTITY.name}`}
        aria-expanded={open}
        className="fixed bottom-5 right-5 z-50 grid size-16 place-items-center rounded-full bg-white shadow-xl ring-4 ring-brand transition hover:scale-105 sm:right-6"
      >
        {open ? <span className="text-3xl text-brand-dark">×</span> : <Avatar size={52} />}
        {!open && turns.length === 0 && (
          <span className="absolute -top-1 -left-1 rounded-full bg-brand px-2 py-0.5 text-xs font-semibold text-white">Pregúntame</span>
        )}
      </button>
    </>
  );
}
