// The agent with mocked models: no credit spent and no keys needed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { MockLanguageModelV4 } from "ai/test";
import { ask } from "../lib/agent";
import type { ModelOption } from "../lib/models";
import { DATA_CONTEXT, tools } from "../lib/tools";

const usage = {
  inputTokens: { total: 1000, noCache: 1000, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 100, text: 100, reasoning: undefined },
};
const says = (text: string) => ({ content: [{ type: "text" as const, text }], finishReason: { unified: "stop" as const, raw: undefined }, usage, warnings: [] });
const calls = (toolName: string, args: unknown) => ({
  content: [{ type: "tool-call" as const, toolCallId: crypto.randomUUID(), toolName, input: JSON.stringify(args) }],
  finishReason: { unified: "tool-calls" as const, raw: undefined }, usage, warnings: [],
});
function fakeModel(id: string, provider: ModelOption["provider"], turns: (ReturnType<typeof says> | ReturnType<typeof calls> | Error)[]) {
  let i = 0;
  const option: ModelOption = {
    id, role: id, provider, price: { input: 2, output: 10 },
    model: new MockLanguageModelV4({
      doGenerate: async () => {
        const t = turns[Math.min(i++, turns.length - 1)];
        if (t instanceof Error) throw t;
        return t;
      },
    }),
  };
  return { option, callCount: () => i };
}
const run = (models: ModelOption[], content = "¿Cuál fue el pico del periodo?") =>
  ask({ messages: [{ role: "user", content }], tools, dataContext: DATA_CONTEXT, models });

test("looks up, answers and leaves a trace with cost", async () => {
  const r = await run([fakeModel("a", "anthropic", [calls("period_summary", {}), says("El pico fue de 6.198.472 el 6 de febrero a las 16:01.")]).option]);
  assert.ok(r.ok);
  assert.equal(r.trace.steps[0].tool, "period_summary");
  assert.deepEqual(r.trace.unsupportedNumbers, []);
  assert.ok(Math.abs(r.trace.costUsd - 0.006) < 1e-9); // (2,000 x 2 + 200 x 10) per million
});

test("flags a made-up number", async () => {
  const r = await run([fakeModel("a", "anthropic", [says("El pico fue de 7.310.000.")]).option]);
  assert.deepEqual(r.trace.unsupportedNumbers, ["7.310.000"]);
});

test("if a provider is down another answers, without retrying the same provider", async () => {
  const down = fakeModel("a", "anthropic", [new Error("down")]);
  const sibling = fakeModel("b", "anthropic", [says("must not answer")]);
  const fallback = fakeModel("c", "google", [says("Hola")]);
  const r = await run([down.option, sibling.option, fallback.option]);
  assert.ok(r.ok);
  assert.equal(r.trace.model, "c");
  assert.equal(sibling.callCount(), 0);
  assert.equal(r.trace.failedAttempts.length, 1);
});

test("a loop stops at 6 steps and moves to the next model", async () => {
  const loop = fakeModel("a", "anthropic", [calls("period_summary", {})]);
  const r = await run([loop.option, fakeModel("b", "anthropic", [says("Listo")]).option]);
  assert.equal(loop.callCount(), 6);
  assert.ok(r.ok && r.trace.model === "b");
});

test("invalid arguments and unknown tools do not break the turn", async () => {
  const r = await run([fakeModel("a", "anthropic", [calls("series", { day: "ayer" }), calls("delete_everything", {}), says("No tengo ese dato.")]).option]);
  assert.ok(r.ok);
  assert.ok(!r.trace.steps.some((s) => s.ok));
});

test("proposes and escalates without executing", async () => {
  const r = await run([fakeModel("a", "anthropic", [calls("propose_alert", { threshold_pct: 20 }), calls("escalate_to_human", { reason: "Queja", summary: "Cobro doble" }), says("Quedó por aprobar.")]).option]);
  assert.ok(r.ok);
  assert.equal(r.proposals.length, 1);
  assert.equal(r.escalation?.reason, "Queja");
});

test("if everything fails, the error is clear", async () => {
  const r = await run([fakeModel("a", "anthropic", [new Error("x")]).option]);
  assert.ok(!r.ok && /no está disponible/.test(r.error));
});
