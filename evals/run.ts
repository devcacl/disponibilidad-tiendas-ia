// Evaluates the real agent. Spends credit.
//   npm run eval              uses the normal route
//   npm run eval -- gemini    tests only that model (sonnet, opus, gemini, gpt)
//   npm run smoke             one question per model that has a key
import cases from "./cases.json";
import { ask } from "../lib/agent";
import { hasApiKey, MODELS, type ModelOption } from "../lib/models";
import { DATA_CONTEXT, tools } from "../lib/tools";

// Questions and expected answers are in Spanish, like real users.
type Case = { name: string; question: string; tool?: string; contains?: string[]; notContains?: string[] };

async function evaluate(c: Case, models?: ModelOption[]) {
  const r = await ask({ messages: [{ role: "user", content: c.question }], tools, dataContext: DATA_CONTEXT, models });
  const text = r.ok ? r.text : r.error;
  const failures = [
    !r.ok && "no answer",
    c.tool && !r.trace.steps.some((s) => s.tool === c.tool && s.ok) && `did not use ${c.tool}`,
    ...(c.contains ?? []).map((x) => !new RegExp(x, "i").test(text) && `missing "${x}"`),
    ...(c.notContains ?? []).map((x) => text.toLowerCase().includes(x.toLowerCase()) && `includes "${x}"`),
    r.trace.unsupportedNumbers.length > 0 && `unsupported numbers: ${r.trace.unsupportedNumbers.join(", ")}`,
  ].filter(Boolean);
  const detail = r.trace.failedAttempts.map((f) => `${f.model}: ${f.reason}`).join("; ");
  console.log(`${failures.length ? "FAIL" : "PASS"} ${c.name} | ${r.trace.model ?? "none"} | ${(r.trace.ms / 1000).toFixed(1)} s | US$${r.trace.costUsd.toFixed(5)}`);
  if (failures.length) console.log(`     ${failures.join("; ")}${detail ? ` (${detail})` : ""}\n     Answer: ${text.slice(0, 300)}`);
  return { pass: !failures.length, cost: r.trace.costUsd };
}

async function main() {
  console.log = ((log) => (...a: unknown[]) => { if (!String(a[0]).startsWith('{"event"')) log(...a); })(console.log);
  const arg = process.argv[2];
  const all = cases as Case[];
  const results: { pass: boolean; cost: number }[] = [];

  if (arg === "--models") {
    for (const [name, m] of Object.entries(MODELS)) {
      if (!hasApiKey(m)) { console.log(`SKIP ${name}: no key in .env.local`); continue; }
      results.push(await evaluate({ ...all[0], name }, [m]));
    }
  } else {
    if (arg && !(arg in MODELS)) throw new Error(`Unknown model: ${arg}. Use ${Object.keys(MODELS).join(", ")}`);
    const only = arg ? [MODELS[arg as keyof typeof MODELS]] : undefined;
    for (const c of all) results.push(await evaluate(c, only));
  }
  const passed = results.filter((r) => r.pass).length;
  console.log(`\n${passed} of ${results.length} passed. Estimated cost: US$${results.reduce((s, r) => s + r.cost, 0).toFixed(4)}`);
  process.exitCode = results.length && passed === results.length ? 0 : 1;
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; });
