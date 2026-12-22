import assert from "node:assert/strict";
import { test } from "node:test";
import { peakHour, totalOrders } from "../lib/calculations";
import { getSales } from "../lib/data";
import { unsupportedNumbers } from "../lib/verify";

test("totals checked by hand", async () => {
  const s = await getSales();
  assert.equal(totalOrders(s, "Bogota").total, 550); // 340 + 210
  assert.equal(totalOrders(s).total, 825); // 550 + 180 + 95
  assert.equal(peakHour(s, "Medellin")?.hour, 12);
});

test("no data is not zero", () => {
  assert.equal(totalOrders([]).total, null);
});

test("detects unsupported numbers and accepts valid formats", () => {
  const data = [{ total: 67141, average: 12.348, share: 0.4567 }];
  assert.deepEqual(unsupportedNumbers("Fueron 67.141, promedio 12,35 y 45,7%", data), []);
  assert.deepEqual(unsupportedNumbers("Fueron 67,141 pedidos", data), []);
  assert.deepEqual(unsupportedNumbers("Fueron 68.000 pedidos", data), ["68.000"]);
});
