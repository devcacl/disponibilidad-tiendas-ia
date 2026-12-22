import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { POST as decide } from "../app/api/decision/route";
import { POST as telegram } from "../app/api/telegram/route";
import type { AgentResult, Trace } from "../lib/agent";
import { alertsFor, notifyOwner } from "../lib/alerts";
import { afterAnswer, chatText, isNew, parseTelegram, telegramAllowed } from "../lib/channels";

const original = { fetch: globalThis.fetch, env: { ...process.env } };
let sent: { url: string; body: Record<string, unknown> }[] = [];
beforeEach(() => {
  sent = [];
  globalThis.fetch = async (url, init) => {
    sent.push({ url: String(url), body: JSON.parse(String(init?.body)) });
    return new Response("{}", { status: 200 });
  };
});
afterEach(() => {
  globalThis.fetch = original.fetch;
  process.env = { ...original.env };
});

const trace = (x: Partial<Trace> = {}): Trace => ({ id: crypto.randomUUID(), promptVersion: "1", model: "m", role: "Modelo principal", failedAttempts: [], ms: 1, inputTokens: 1, outputTokens: 1, costUsd: 0.001, steps: [], unsupportedNumbers: [], ...x });
const ok = (x?: Partial<Trace>): AgentResult => ({ ok: true, text: "Hola", proposals: [], escalation: null, trace: trace(x) });
const configure = () => Object.assign(process.env, { TELEGRAM_BOT_TOKEN: "token", TELEGRAM_OWNER_CHAT_ID: "7", SUPABASE_URL: "https://x.supabase.co", SUPABASE_SECRET_KEY: "s" });
const post = (body: unknown, headers = {}) => new Request("http://local", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers });

test("alerts only when something deserves it", () => {
  assert.deepEqual(alertsFor(ok()), []);
  const failure = [{ model: "a", role: "Modelo principal", reason: "HTTP 529" }];
  assert.deepEqual(alertsFor(ok({ failedAttempts: failure, unsupportedNumbers: ["731"], costUsd: 0.5 })).map((a) => a.kind), ["fallback", "numbers", "cost"]);
  assert.deepEqual(alertsFor({ ok: false, error: "x", trace: trace({ failedAttempts: failure }) }).map((a) => a.kind), ["outage"]);
  assert.deepEqual(alertsFor({ ok: false, error: "Escribe una pregunta.", trace: trace() }), []);
});

test("groups repeated alerts, but never an escalation", async () => {
  configure();
  const a = { kind: "test", title: "t", detail: "d" };
  assert.deepEqual([await notifyOwner(a, 1), await notifyOwner(a, 2), await notifyOwner(a, 700_000)], [true, false, true]);
  const e = { ...a, kind: "escalation" };
  assert.deepEqual([await notifyOwner(e, 1), await notifyOwner(e, 2)], [true, true]);
});

test("stores metadata, not the text", async () => {
  configure();
  await afterAnswer(ok(), "web");
  assert.equal(sent.length, 1);
  assert.ok(!JSON.stringify(sent[0].body).includes("Hola"));
});

test("without configuration it neither sends nor stores", async () => {
  for (const k of ["TELEGRAM_BOT_TOKEN", "SUPABASE_URL"]) delete process.env[k];
  const r = await decide(post({ traceId: crypto.randomUUID(), decision: "approved", escalation: { reason: "m", summary: "r" }, proposals: [] }));
  assert.deepEqual(await r.json(), { saved: false, notified: false });
  assert.equal(sent.length, 0);
});

test("an approved escalation notifies; a rejected one does not", async () => {
  configure();
  const base = { traceId: crypto.randomUUID(), escalation: { reason: "Cobro doble", summary: "r" }, proposals: [] };
  assert.equal((await (await decide(post({ ...base, decision: "approved" }))).json()).notified, true);
  assert.match(String(sent.find((e) => e.url.includes("telegram"))?.body.text), /Cobro doble/);
  assert.equal((await (await decide(post({ ...base, decision: "rejected" }))).json()).notified, false);
  assert.equal((await decide(post("not json"))).status, 400);
});

test("the Telegram webhook rejects unsigned calls", async () => {
  delete process.env.TELEGRAM_WEBHOOK_SECRET;
  assert.equal((await telegram(post({}))).status, 401);
  process.env.TELEGRAM_WEBHOOK_SECRET = "x";
  assert.equal((await telegram(post({}, { "x-telegram-bot-api-secret-token": "y" }))).status, 401);
  assert.equal((await telegram(post({}, { "x-telegram-bot-api-secret-token": "x" }))).status, 200);
});


test("parses Telegram messages, ignores the rest and does not repeat", () => {
  assert.deepEqual(parseTelegram({ update_id: 1, message: { chat: { id: 7 }, text: " hola " } }), { id: "t1", chat: "7", text: "hola" });
  assert.equal(parseTelegram({ update_id: 1, message: { chat: { id: 7 }, photo: [] } }), null);
  assert.deepEqual([isNew("z1"), isNew("z1")], [true, false]);
});

test("the Telegram bot only serves the owner unless opened", () => {
  Object.assign(process.env, { TELEGRAM_OWNER_CHAT_ID: "7" });
  delete process.env.TELEGRAM_OPEN;
  assert.deepEqual([telegramAllowed("7"), telegramAllowed("8")], [true, false]);
  assert.match(chatText(ok({ unsupportedNumbers: ["9"] })), /no pude confirmar/);
});

test("R7: an approved alert rule notifies the owner; a rejected one does not", async () => {
  configure();
  const base = { traceId: crypto.randomUUID(), escalation: null, proposals: [{ tool: "propose_alert", data: { threshold_pct: 20, reference_drop: "2026-02-10 15:24" } }] };
  assert.equal((await (await decide(post({ ...base, decision: "approved" }))).json()).notified, true);
  assert.match(String(sent.find((e) => e.url.includes("telegram"))?.body.text), /cae 20% o más/);
  assert.equal((await (await decide(post({ ...base, decision: "rejected" }))).json()).notified, false);
});
