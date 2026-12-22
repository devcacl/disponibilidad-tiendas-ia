import assert from "node:assert/strict";
import { test } from "node:test";
import { aggregate, compareSameTime, dailyStats, findDrops, findGaps, periodSummary } from "../lib/calculations";
import { getSeries } from "../lib/data";
import type { Series } from "../lib/ingest";
import { toPlainText, unsupportedNumbers } from "../lib/verify";

// Synthetic day: 2026-03-02, one sample every 10 s from 10:00 to 10:20 Bogota time (15:00Z).
const START = Date.parse("2026-03-02T15:00:00Z");
const synthetic = (values: (number | null)[]): Series => ({ metric: "m", stepMs: 10_000, start: START, values });

test("R4: flags a 50% drop against 5 minutes earlier", () => {
  const values = [...Array(60).fill(1000), ...Array(30).fill(500)];
  const drops = findDrops(synthetic(values));
  assert.equal(drops.length, 1);
  assert.equal(drops[0].start, "2026-03-02 10:10");
  assert.equal(drops[0].pct, 50);
  assert.equal(drops[0].kind, "abnormal");
});

test("R4: a drop repeated at the same time on 3 days is recurring", () => {
  const day = [...Array(60).fill(1000), ...Array(30).fill(500), ...Array(8640 - 90).fill(null)];
  const drops = findDrops(synthetic([...day, ...day, ...day]));
  assert.equal(drops.length, 3);
  assert.ok(drops.every((d) => d.kind === "recurring"));
});

test("R4: small changes are not drops", () => {
  assert.equal(findDrops(synthetic([...Array(60).fill(1000), ...Array(30).fill(950)])).length, 0);
});

test("R2: gaps are reported and empty buckets are null, not zero", () => {
  const s = synthetic([...Array(30).fill(100), ...Array(30).fill(null), ...Array(30).fill(100)]);
  assert.equal(findGaps(s)[0].minutes, 5);
  const buckets = aggregate(s, "2026-03-02", 1).filter((b) => b.start >= "2026-03-02 10:00" && b.start < "2026-03-02 10:15");
  assert.equal(buckets.find((b) => b.start === "2026-03-02 10:06")?.avg, null);
  assert.equal(buckets.find((b) => b.start === "2026-03-02 10:00")?.avg, 100);
});

test("R6: one day at 15 minutes fits the tool result limit", () => {
  assert.ok(JSON.stringify(aggregate(getSeries(), "2026-02-10", 15)).length < 6_000 * 2);
});

// Real data, checked against an independent profiling script.
test("real data: period, peak and coverage", () => {
  const s = getSeries();
  const p = periodSummary(s);
  assert.equal(s.values.filter((v) => v !== null).length, 67_141);
  assert.equal(p.from, "2026-02-01 06:11");
  assert.equal(p.to, "2026-02-11 15:00");
  assert.deepEqual(p.peak, { value: 6_198_472, day: "2026-02-06", time: "16:01" });
  assert.equal(dailyStats(s).length, 11);
  assert.ok(findDrops(s).some((d) => d.start === "2026-02-10 15:24" && d.kind === "abnormal"));
});

test("detects unsupported numbers and accepts valid formats", () => {
  const data = [{ total: 67141, average: 12.348, share: 0.4567 }];
  assert.deepEqual(unsupportedNumbers("Fueron 67.141, promedio 12,35 y 45,7%", data), []);
  assert.deepEqual(unsupportedNumbers("Fueron 67,141 pedidos", data), []);
  assert.deepEqual(unsupportedNumbers("Fueron 68.000 pedidos", data), ["68.000"]);
  assert.deepEqual(unsupportedNumbers("No hay datos entre la 1:00 y las 5:59", data), []);
});

test("R9: the 2026-02-10 15:30 drop is far below the same time on other days", () => {
  const r = compareSameTime(getSeries(), "2026-02-10", "15:30");
  assert.ok(r.value !== null && r.typicalOtherDays !== null);
  assert.ok(r.deviationPct! < -50);
  assert.equal(r.minutesBefore + r.minutesAfter, r.windowMinutes); // the stated window is the computed one
  assert.ok(r.timesBelowTypical! > 2 && r.minOtherDays! <= r.typicalOtherDays! && r.typicalOtherDays! <= r.maxOtherDays!);
  assert.deepEqual(unsupportedNumbers("Ventana de 5 minutos: 2,5 antes y 2,5 después", [r]), []);
  assert.equal(compareSameTime(getSeries(), "2026-02-03", "03:00").value, null); // night pause: no data, not zero
});

test("R10: removes markdown marks and keeps the words", () => {
  assert.equal(toPlainText("Son **recurrentes**.\n- uno\n## Título"), "Son recurrentes.\n• uno\nTítulo");
  assert.equal(toPlainText("Estaba *56,7 % por debajo* de lo típico; 2 * 3"), "Estaba 56,7 % por debajo de lo típico; 2 * 3");
});
