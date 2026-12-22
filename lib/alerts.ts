// Telegram notices to the person in charge of the AI. Without configuration they do nothing.
import type { AgentResult } from "./agent";

export type Alert = { kind: string; title: string; detail: string };

const HIGH_COST_USD = Number(process.env.ALERT_COST_USD ?? 0.1);
const SLOW_MS = 45_000;
const QUIET_MS = 10 * 60_000;
const lastSent = new Map<string, number>(); // per instance: reduces repeats, does not remove them

// What deserves to interrupt a person. No questions or personal data.
// Titles and details are read by the owner on Telegram, so they stay in Spanish.
export function alertsFor({ trace, ...r }: AgentResult): Alert[] {
  const id = `Id ${trace.id}`;
  const failures = trace.failedAttempts.map((f) => `${f.role}: ${f.reason}`).join("; ");
  const a: Alert[] = [];
  if (!r.ok && trace.failedAttempts.length) a.push({ kind: "outage", title: "El asistente no pudo responder", detail: `${failures}. ${id}` });
  if (r.ok && trace.failedAttempts.length) a.push({ kind: "fallback", title: "Respondió un modelo de respaldo", detail: `${failures}. Respondió: ${trace.role}. ${id}` });
  if (trace.unsupportedNumbers.length) a.push({ kind: "numbers", title: "Respuesta con cifras sin respaldo", detail: `${trace.unsupportedNumbers.length} por revisar. ${id}` });
  if (trace.costUsd > HIGH_COST_USD) a.push({ kind: "cost", title: "Pregunta costosa", detail: `US$${trace.costUsd.toFixed(3)}. ${id}` });
  if (trace.ms > SLOW_MS) a.push({ kind: "slow", title: "Respuesta lenta", detail: `${Math.round(trace.ms / 1000)} s. ${id}` });
  return a;
}

export async function sendTelegram(chat: string, text: string): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token || !chat) return false;
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text: text.slice(0, 4_000) }),
      signal: AbortSignal.timeout(10_000),
    });
    return r.ok;
  } catch {
    return false; // not logged: the URL contains the token
  }
}

export async function notifyOwner(a: Alert, now = Date.now()): Promise<boolean> {
  // Decisions a person approved always go through; technical alerts are grouped.
  if (a.kind !== "escalation" && a.kind !== "alert_rule") {
    if (now - (lastSent.get(a.kind) ?? -Infinity) < QUIET_MS) return false;
    lastSent.set(a.kind, now);
  }
  return sendTelegram(process.env.TELEGRAM_OWNER_CHAT_ID?.trim() ?? "", `${a.title}\n${a.detail}`);
}
