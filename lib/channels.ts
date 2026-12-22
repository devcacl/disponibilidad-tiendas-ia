// Every channel (web and Telegram) uses the same agent, audit log and alerts.
import { createHash, timingSafeEqual } from "node:crypto";
import { ask, type AgentResult, type Message } from "./agent";
import { alertsFor, notifyOwner, sendTelegram } from "./alerts";
import { recordEvent } from "./audit";
import { DATA_CONTEXT, tools } from "./tools";

export const answer = (messages: Message[], deep = false) => ask({ messages, deep, tools, dataContext: DATA_CONTEXT });

// Runs after answering, so the user does not wait for it.
export async function afterAnswer(r: AgentResult, channel: string) {
  const { trace } = r;
  await Promise.all([
    recordEvent({
      type: "answer",
      trace_id: trace.id,
      channel,
      data: { ok: r.ok, model: trace.model, ms: trace.ms, cost_usd: trace.costUsd, input_tokens: trace.inputTokens, output_tokens: trace.outputTokens, tools: trace.steps.map((s) => s.tool), unsupported_numbers: trace.unsupportedNumbers.length, failed_attempts: trace.failedAttempts.length, prompt_version: trace.promptVersion },
    }),
    ...alertsFor(r).map((a) => notifyOwner(a)),
  ]);
}

// Chat channels show plain text; user-facing wording stays in Spanish.
export function chatText(r: AgentResult): string {
  if (!r.ok) return r.error;
  const parts = [r.text];
  if (r.trace.unsupportedNumbers.length) parts.push(`Ojo: no pude confirmar estas cifras con los datos: ${r.trace.unsupportedNumbers.join(", ")}.`);
  if (r.escalation || r.proposals.length) parts.push("Para aprobar o confirmar, entra a la aplicación web.");
  return parts.join("\n\n");
}

const digest = (s: string) => createHash("sha256").update(s).digest();
export const safeEqual = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));

// Telegram resends a message if we are slow: answer once per instance.
const seen = new Set<string>();
export function isNew(id: string): boolean {
  if (seen.has(id)) return false;
  seen.add(id);
  if (seen.size > 500) seen.delete(seen.values().next().value!);
  return true;
}

export type Incoming = { id: string; chat: string; text: string };

export function parseTelegram(u: unknown): Incoming | null {
  const x = u as { update_id?: number; message?: { chat?: { id?: number }; text?: string } } | null;
  const chat = x?.message?.chat?.id;
  const text = x?.message?.text?.trim();
  return x?.update_id !== undefined && chat !== undefined && text ? { id: `t${x.update_id}`, chat: String(chat), text } : null;
}

// A public bot spends its payer's credit: by default it only answers the owner.
export const telegramAllowed = (chat: string) => process.env.TELEGRAM_OPEN === "true" || chat === process.env.TELEGRAM_OWNER_CHAT_ID?.trim();

export async function handleTelegram(m: Incoming) {
  if (m.text === "/start") return void (await sendTelegram(m.chat, "Hola. Pregúntame sobre los datos."));
  const r = await answer([{ role: "user", content: m.text }]);
  await sendTelegram(m.chat, chatText(r));
  await afterAnswer(r, "telegram");
}
