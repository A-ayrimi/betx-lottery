import test from "node:test";
import assert from "node:assert/strict";
import { buildTimeCandles, reconcileCandles } from "../src/lib/candleSeries.ts";
import { previewVaultCandles } from "../src/lib/previewCandles.ts";

test("vault 5m candles handle idle flatlines, ticket inflows, prize outflows, and vault floor clamping", () => {
  const stepMs = 300_000;
  const baseTs = Date.UTC(2026, 11, 1, 7, 0, 0);
  const initial = 20;
  const floor = 18;

  const events = [
    { ts: baseTs + 1 * stepMs + 30_000, delta: 10, balanceAfter: 30, kind: "ticket_purchase" },
    { ts: baseTs + 2 * stepMs + 45_000, delta: -6, balanceAfter: 24, kind: "prize_payout" },
    { ts: baseTs + 4 * stepMs + 15_000, delta: -12, balanceAfter: 12, kind: "prize_payout" },
  ];

  const span = 4 * stepMs;
  const now = baseTs + 4 * stepMs + 60_000;
  const rawCandles = buildTimeCandles(events, stepMs, span, now, initial, 18, floor);
  const reconciled = reconcileCandles(rawCandles, 18, initial, floor);

  assert.equal(reconciled.length, 5);
  assert.ok(reconciled.every((c, i) => i === 0 || c.t - reconciled[i - 1].t === stepMs));

  // 1) Idle bucket 0 -> flatline at initial balance
  assert.equal(reconciled[0].n, 0);
  assert.equal(reconciled[0].o, 20);
  assert.equal(reconciled[0].h, 20);
  assert.equal(reconciled[0].l, 20);
  assert.equal(reconciled[0].c, 20);

  // 2) Ticket purchase bucket 1 -> upward candle with inflow
  assert.equal(reconciled[1].n, 1);
  assert.equal(reconciled[1].inflow, 10);
  assert.equal(reconciled[1].outflow, 0);
  assert.ok(reconciled[1].c > reconciled[1].o);
  assert.equal(reconciled[1].c, 30);

  // 3) Prize payout bucket 2 -> red candle with outflow
  assert.equal(reconciled[2].n, 1);
  assert.equal(reconciled[2].outflow, 6);
  assert.ok(reconciled[2].c < reconciled[2].o);
  assert.equal(reconciled[2].c, 24);

  // 4) Idle bucket 3 -> flatline at previous close
  assert.equal(reconciled[3].n, 0);
  assert.equal(reconciled[3].o, 24);
  assert.equal(reconciled[3].h, 24);
  assert.equal(reconciled[3].l, 24);
  assert.equal(reconciled[3].c, 24);

  // 5) Large payout bucket 4 -> preserves vaultFloor
  assert.equal(reconciled[4].outflow, 12);
  assert.ok(reconciled[4].c >= floor);
  assert.ok(reconciled[4].l >= floor);

  // Preview 5m bucket cadence
  const previewSeries = previewVaultCandles("5m", now, {
    outflows: [{ ts: baseTs + 2 * stepMs + 10_000, amount: 4, kind: "prize" }],
    current: 22,
  });
  assert.ok(previewSeries.length >= 2);
  assert.equal(previewSeries[1].t - previewSeries[0].t, stepMs);
});
