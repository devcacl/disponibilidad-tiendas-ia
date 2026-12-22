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

function Avatar() {
  return IDENTITY.image ? (
    <Image src={IDENTITY.image} alt="" width={64} height={64} className="size-16 object-contain" priority />
  ) : (
    <span aria-hidden className="grid size-14 place-items-center rounded-full bg-brand text-xl font-bold text-white">{IDENTITY.name[0]}</span>
  );
}

export function Chat({ examples }: { examples: string[] }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [deep, setDeep] = useState(false);
  const loading = turns.at(-1)?.result === null;
  const done = turns.flatMap((t) => (t.result ? [t.result] : []));

  // The dashboard can hand a question to the chat (e.g. "Avísame si se repite").
  const sendRef = useRef<(q: string) => void>(() => {});
  useEffect(() => {
    const onAsk = (e: Event) => sendRef.current((e as CustomEvent<string>).detail);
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
    <section aria-label={`Chat con ${IDENTITY.name}`} className="flex flex-col gap-4 rounded-2xl border border-line bg-white p-5 text-lg text-ink">
      <header className="flex items-center gap-3">
        <Avatar />
        <div>
          <h2 className="text-xl font-bold">{IDENTITY.name}</h2>
          <p className="text-base text-muted">{IDENTITY.tagline}</p>
        </div>
      </header>

      {turns.length === 0 && (
        <div className="flex flex-wrap gap-2">
          {examples.map((e) => (
            <button key={e} onClick={() => send(e)} className="rounded-full border border-line px-4 py-2 text-base hover:bg-canvas">
              {e}
            </button>
          ))}
        </div>
      )}

      <div aria-live="polite" className="flex flex-col gap-4">
        {turns.map(({ question, result, decisionNote }, i) => (
          <article key={i} className="flex flex-col gap-2">
            <p className="self-end rounded-2xl bg-brand px-4 py-2 text-white">{question}</p>
            {!result && <p className="text-muted">{IDENTITY.name} está consultando los datos…</p>}
            {result && !result.ok && <p role="alert" className="rounded-xl bg-red-50 p-3 text-red-800">{result.error}</p>}
            {result?.ok && (
              <>
                <p className="whitespace-pre-wrap">{result.text}</p>
                {result.trace.unsupportedNumbers.length > 0 && (
                  <p className="rounded-xl bg-amber-50 p-3 text-base text-amber-900">
                    No pude confirmar estas cifras con los datos: {result.trace.unsupportedNumbers.join(", ")}. Revísalas antes de usarlas.
                  </p>
                )}
                {(result.proposals.length > 0 || result.escalation) && (
                  <div className="rounded-xl border border-brand p-3 text-base">
                    <p className="font-semibold">{result.escalation ? "Pasar a una persona" : "Acción propuesta"}</p>
                    {result.escalation && <p>{result.escalation.reason}: {result.escalation.summary}</p>}
                    {result.proposals.map((p, j) => (
                      <p key={j}>{label(p.tool)}: {Object.entries((p.data ?? {}) as object).map(([k, v]) => `${label(k)} ${v}`).join(", ")}</p>
                    ))}
                    {decisionNote ? (
                      <p className="mt-2 text-muted">{decisionNote}</p>
                    ) : (
                      <div className="mt-2 flex gap-2">
                        <button onClick={() => decide(i, "approved")} className="rounded-lg bg-brand px-4 py-2 text-white">Aprobar</button>
                        <button onClick={() => decide(i, "rejected")} className="rounded-lg border border-line px-4 py-2">Rechazar</button>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
            {result?.trace && (
              <details className="text-base text-muted">
                <summary className="cursor-pointer">Ver de dónde sale</summary>
                <ul className="mt-1 list-disc pl-6">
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

      <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="flex flex-col gap-2">
        <div className="flex gap-2">
          <input value={input} onChange={(e) => setInput(e.target.value)} maxLength={2000} aria-label="Tu pregunta" placeholder="Pregunta sobre los datos" className="min-w-0 flex-1 rounded-lg border border-line px-4 py-3" />
          <button disabled={loading || !input.trim()} className="rounded-lg bg-brand px-5 text-white disabled:opacity-50">Enviar</button>
        </div>
        <label className="flex items-center gap-2 text-base">
          <input type="checkbox" checked={deep} onChange={(e) => setDeep(e.target.checked)} /> Analizar a fondo
        </label>
      </form>

      {done.length > 0 && (
        <p className="border-t border-line pt-3 text-base text-muted">
          Esta sesión: {done.length} {done.length === 1 ? "pregunta" : "preguntas"} · {usd(done.reduce((s, r) => s + (r.trace?.costUsd ?? 0), 0))} estimados ·{" "}
          {done.filter((r) => r.ok && r.trace.unsupportedNumbers.length === 0).length} sin cifras por revisar · {done.filter((r) => r.ok && r.escalation).length} escaladas
        </p>
      )}
    </section>
  );
}
