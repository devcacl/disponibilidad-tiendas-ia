import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeSamples, parseCsv, parseHeaderTime, qualityReport } from "../lib/ingest";

const header = (times: string[]) => ["Plot name", "metric (sf_metric)", "Value Prefix", "Value Suffix", ...times.map((t) => `Sun Feb 01 2026 ${t} GMT-0500 (hora estándar de Colombia)`)].join(",");
const csv = (times: string[], values: number[]) => `${header(times)}\nNOW,visible_stores,,,${values.join(",")}\n`;

test("parses the header time with its offset", () => {
  assert.equal(parseHeaderTime("Sun Feb 01 2026 06:59:40 GMT-0500 (hora estándar de Colombia)"), Date.parse("2026-02-01T11:59:40Z"));
  assert.equal(parseHeaderTime("Plot name"), null);
});

test("R1: merges overlapping files without duplicating instants", () => {
  const a = parseCsv(csv(["07:00:00", "07:00:10"], [10, 20]));
  const b = parseCsv(csv(["07:00:10", "07:00:20"], [20, 30]));
  const s = mergeSamples([a, b]);
  assert.deepEqual(s.values, [10, 20, 30]);
  assert.equal(s.metric, "visible_stores");
});

test("R1: fails when the same instant has two values", () => {
  const a = parseCsv(csv(["07:00:00"], [10]));
  const b = parseCsv(csv(["07:00:00"], [11]));
  assert.throws(() => mergeSamples([a, b]), /Conflicting/);
});

test("R2: a missing instant stays null, never zero", () => {
  const s = mergeSamples([parseCsv(csv(["07:00:00", "07:00:30"], [10, 40]))]);
  assert.deepEqual(s.values, [10, null, null, 40]);
});

test("quality report counts overlaps, gaps and zeros", () => {
  const a = parseCsv(csv(["07:00:00", "07:00:10"], [0, 20]));
  const b = parseCsv(csv(["07:00:10", "07:00:30"], [20, 40]));
  const q = qualityReport([a, b], 1, mergeSamples([a, b]));
  assert.deepEqual(q, { filesRead: 2, filesIgnored: 1, cellsRead: 4, uniqueSamples: 3, overlappingCells: 1, conflicts: 0, emptySlots: 1, zeros: 1 });
});
