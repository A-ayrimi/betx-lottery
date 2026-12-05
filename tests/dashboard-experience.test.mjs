import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { clampBarView, panBarView, resizeBarView, zoomBarView } from "../src/lib/chartViewport.ts";
import { reconcileCandles, withActiveBalance } from "../src/lib/candleSeries.ts";
import { previewVaultPayload } from "../src/lib/previewCandles.ts";
import {
  chunkSerial,
  drawCandidateSerial,
  drawStageAt,
  drawStageProgress,
  DRAW_STAGE_MS,
  verifyDrawProof,
  winnerAccount,
  winnerWallet,
} from "../src/lib/drawReveal.ts";
import { pickRandomSlots } from "../src/lib/ticketSelection.ts";
import {
  countdownUrgent,
  formatCountdown,
  roundWindowTarget,
  ticketWindowTarget,
  ROUND_WINDOW_MAX_MS,
  ROUND_WINDOW_MIN_MS,
} from "../src/lib/roundClock.ts";
import {
  createPreviewState,
  demoVaultAfterDraw,
  previewWinners,
} from "../src/lib/demoSession.ts";
import { deriveTierAmounts } from "../src/lib/tierMath.ts";

test("timeline handles widen and narrow the visible window in the correct direction", () => {
  const view = { offset: 20, count: 20 };
  const widenedFromStart = resizeBarView(view, 60, "time-start", -8);
  const narrowedFromStart = resizeBarView(view, 60, "time-start", 8);
  const widenedFromEnd = resizeBarView(view, 60, "time-end", 8);
  const narrowedFromEnd = resizeBarView(view, 60, "time-end", -8);

  assert.ok(widenedFromStart.count > view.count);
  assert.ok(narrowedFromStart.count < view.count);
  assert.ok(widenedFromEnd.count > view.count);
  assert.ok(narrowedFromEnd.count < view.count);

  assert.equal(widenedFromStart.offset, 12);
  assert.equal(narrowedFromStart.offset, 28);
  assert.equal(widenedFromEnd.offset, 20);
  assert.equal(narrowedFromEnd.offset, 20);
  assert.ok(Math.min(widenedFromStart.count, narrowedFromStart.count) >= 8);
});

test("timeline panning and wheel zoom move through history without leaving the data range", () => {
  const view = { offset: 20, count: 20 };
  assert.equal(panBarView(view, 60, -12).offset, 8);
  assert.equal(panBarView(view, 60, 12).offset, 32);
  assert.equal(panBarView(view, 60, -100).offset, 0);
  assert.equal(panBarView(view, 60, 100).offset, 40);

  const zoomedOut = zoomBarView(view, 60, 240, 0.5);
  const zoomedIn = zoomBarView(view, 60, -240, 0.5);
  assert.ok(zoomedOut.count > view.count);
  assert.ok(zoomedIn.count < view.count);
  assert.equal(clampBarView(zoomedOut, 60).count, zoomedOut.count);
  assert.equal(clampBarView(zoomedIn, 60).count, zoomedIn.count);
});

test("chart source keeps clipping, active balance and keyboard history navigation wired", async () => {
  const chart = await readFile(new URL("../src/components/VaultCandleChart.tsx", import.meta.url), "utf8");
  assert.ok(chart.includes('<clipPath id={`${clipId}-plot`}>'));
  assert.ok(chart.includes('<rect x={padL} y={padT} width={plotW} height={plotH} />'));
  assert.ok(chart.includes('clipPath={`url(#${clipId}-plot)`}'));
  assert.ok(chart.includes('addEventListener("wheel", onWheel, { passive: false })'));
  assert.ok(chart.includes("wheelBars(deltaX, deltaY, e.shiftKey, plotW)"));
  assert.ok(chart.includes("resizeBarView(startView, n"));
  assert.ok(chart.includes("zoomBarView("));
  assert.ok(chart.includes("panBarView("));
  assert.ok(chart.includes('e.key === "ArrowLeft" || e.key === "ArrowRight"'));
  assert.ok(chart.includes('e.key === "End"'));
  assert.ok(chart.includes("currentBalance={activeBalance}"));
  assert.ok(chart.includes("initialCapital={chartFloor}"));
  assert.ok(chart.includes('formatVaultAxisUsd(currentBalance, VAULT_USD_STEP)'));
  assert.ok(chart.includes("normalizeVaultCandles(candles)"));
  assert.ok(chart.includes("const color = c.c > c.o ? C_UP : c.c < c.o ? C_DOWN : C_FLAT;"));
  assert.ok(chart.includes("y1={yOf(c.h)} y2={yOf(c.l)}"));
  assert.ok(chart.includes("strokeWidth={2} strokeLinecap=\"round\""));
  assert.ok(chart.includes("const bh = Math.max(3, Math.abs(yO - yC));"));
  assert.ok(chart.includes("aria-label={d.vaultChart.candleLegend}"));
  assert.ok(chart.includes("useState<number | null>(null)"));
  assert.ok(chart.includes('const countdownText = mm === null || ss === null ? "--:--"'));
  assert.ok(chart.includes("const tick = () => setNowTickMs(Date.now());"));
  assert.ok(chart.includes("border-t border-rule/60 pt-3"));
  assert.ok(!chart.includes("pe-28 sm:pe-32"));
  assert.ok(!chart.includes("useState<number>(() => Date.now())"));
  assert.ok(!chart.includes("applyVaultDemoDisplayVariance"));
});

test("fullscreen chart uses lightweight-charts with LTR USD formatting and vault floor sync", async () => {
  const chart = await readFile(new URL("../src/components/VaultCandleChart.tsx", import.meta.url), "utf8");
  const lightweight = await readFile(new URL("../src/components/LightweightVaultCandles.tsx", import.meta.url), "utf8");
  const manifest = await readFile(new URL("../package.json", import.meta.url), "utf8");

  assert.match(chart, /<LightweightVaultCandles/);
  assert.match(chart, /vaultFloor=\{chartFloor\}/);
  assert.match(chart, /currentBalance=\{activeBalance\}/);
  assert.match(chart, /fullscreenBody \?\? body/);
  assert.match(lightweight, /from "lightweight-charts"/);
  assert.match(lightweight, /createChart\(host/);
  assert.match(lightweight, /CandlestickSeries/);
  assert.match(lightweight, /LineStyle\.Dashed/);
  assert.match(lightweight, /vaultFloor/);
  assert.match(lightweight, /formatVaultUsd\(price, "en"\)/);
  assert.match(lightweight, /VAULT_USD_STEP/);
  assert.match(lightweight, /dir="ltr"/);
  assert.match(manifest, /"lightweight-charts"/);
  assert.match(manifest, /"decimal\.js"/);
});

test("active balance anchoring keeps the final close exact and never invents red candles", () => {
  const inflowOnly = [
    { ts: 0, delta: 12, balanceAfter: 32, kind: "treasury_contribution" },
    { ts: 1000, delta: 8, balanceAfter: 40, kind: "fee" },
  ];
  const candles = reconcileCandles(
    [
      { t: 0, o: 20, h: 32, l: 20, c: 32, volume: 12, fees: 12, n: 1, inflow: 12, outflow: 0 },
      { t: 1000, o: 32, h: 40, l: 20, c: 20, volume: 8, fees: 8, n: 1, inflow: 8, outflow: 0 },
    ],
    40,
    20,
  );
  assert.equal(candles[0].o, 20);
  assert.equal(candles[candles.length - 1].c, 40);
  assert.equal(candles.some((candle) => candle.c < candle.o), false);
  assert.equal(inflowOnly.length, 2);

  const payload = previewVaultPayload("24h", Date.UTC(2026, 0, 1), 73.25, 20);
  const aligned = withActiveBalance(payload, 73.25, 20);
  assert.equal(aligned.summary.current, 73.25);
  assert.equal(aligned.summary.initialCapital, 20);
  assert.equal(aligned.candles[0].o, 20);
  assert.equal(aligned.candles[aligned.candles.length - 1].c, 73.25);
  assert.equal(aligned.candles.some((candle) => candle.c < candle.o), false);

  const ratcheted = reconcileCandles(
    [
      { t: 0, o: 20, h: 27.5, l: 20, c: 27.5, volume: 10, fees: 10, n: 1, inflow: 10, outflow: 0 },
      { t: 1000, o: 27.5, h: 27.5, l: 10, c: 10, volume: 20, fees: 0, n: 1, inflow: 0, outflow: 20 },
    ],
    27.5,
    20,
    27.5,
  );
  assert.equal(ratcheted[0].o, 27.5);
  assert.equal(ratcheted.every((candle) => candle.l >= 27.5), true);
  assert.equal(ratcheted.every((candle, index) => index === 0 || candle.c >= ratcheted[index - 1].c), true);
  assert.equal(ratcheted[ratcheted.length - 1].c, 27.5);
});

test("draw reveal progresses through all stages and locks on the real winner", () => {
  assert.equal(drawStageAt(0), "verify");
  assert.equal(drawStageAt(DRAW_STAGE_MS * 0.35), "scan");
  assert.equal(drawStageAt(DRAW_STAGE_MS * 0.85), "decelerate");
  assert.equal(drawStageAt(DRAW_STAGE_MS), "reveal");

  const serials = ["BTX-R1-AAAAAAAAA-X", "BTX-R1-BBBBBBBBB-Y", "BTX-R1-CCCCCCCCC-Z"];
  const winner = serials[2];
  for (let elapsed = 0; elapsed < DRAW_STAGE_MS * 0.95; elapsed += 50) {
    assert.notEqual(drawCandidateSerial(serials, winner, elapsed), winner);
  }
  assert.equal(drawCandidateSerial(serials, winner, DRAW_STAGE_MS * 0.99), winner);
  assert.equal(drawCandidateSerial(serials, winner, DRAW_STAGE_MS), winner);
  assert.equal(drawCandidateSerial([winner], winner, DRAW_STAGE_MS * 0.9), "---- ---- ----");
  assert.equal(drawCandidateSerial([winner], winner, DRAW_STAGE_MS), winner);
});

test("quick ticket selection samples distinct available slots and validates its random source", () => {
  const offsets = [3, 0, 1];
  const selected = pickRandomSlots([1, 2, 3, 4, 4, 0, -1], 3, () => offsets.shift());
  assert.deepEqual(selected, [1, 2, 4]);
  assert.deepEqual(pickRandomSlots([1, 2, 3], 8, () => 0), [1, 2, 3]);
  assert.deepEqual(pickRandomSlots([1, 2, 3], -1, () => 0), []);
  assert.throws(() => pickRandomSlots([1, 2], 1, () => 2), RangeError);
});

test("draw proof verifier matches the server commitment and HMAC winner index", async () => {
  const roundId = 42;
  const serverSeed = "public-test-seed";
  const serials = ["BTX-R42-AAAAAAAAA-X", "BTX-R42-BBBBBBBBB-Y", "BTX-R42-CCCCCCCCC-Z"];
  const seedHash = createHash("sha256").update(serverSeed).digest("hex");
  const digest = createHmac("sha256", serverSeed).update(`${roundId}:${serials.join(",")}`).digest("hex");
  const winningSerial = serials[parseInt(digest.slice(0, 13), 16) % serials.length];

  assert.equal(await verifyDrawProof({ roundId, seedHash, serverSeed, serials, winningSerial }), true);
  assert.equal(await verifyDrawProof({ roundId, seedHash: "0".repeat(64), serverSeed, serials, winningSerial }), false);
  assert.equal(await verifyDrawProof({ roundId, seedHash, serverSeed, serials, winningSerial: serials[0] === winningSerial ? serials[1] : serials[0] }), false);
  assert.equal(await verifyDrawProof({ roundId, seedHash, serverSeed, serials: [...serials, serials[0]], winningSerial }), false);
  assert.equal(await verifyDrawProof({ roundId, seedHash, serverSeed, serials: [serials[0], null], winningSerial }), false);
});

test("long ticket serials split without a lone trailing character", () => {
  for (const serial of [
    "BTX-R1-ABCDEFGH-X",
    "BTX-R1-ABCDEFGHIJKLMNOP-X",
    "BTX-R1-ABCDEFGHIJKLMNOPQ-X",
  ]) {
    const parts = chunkSerial(serial);
    assert.equal(parts.join(""), serial);
    assert.ok(parts.every((part) => part.length > 1));
  }
});

test("draw UI source exposes staged reveal, winner identity and verification link", async () => {
  const readSource = (relative) => readFile(new URL(relative, import.meta.url), "utf8");
  const toasts = await readSource("../src/components/Toasts.tsx");
  const demo = await readSource("../src/lib/demoSession.ts");
  const store = await readSource("../src/lib/store.ts");
  const locales = ["en", "fa", "es", "ar", "tr", "ru"];
  const dictionaries = await Promise.all(
    locales.map((locale) => readSource(`../src/i18n/dictionaries/${locale}.ts`)),
  );

  assert.ok(toasts.includes("d.draw.stageVerify"));
  assert.ok(toasts.includes("d.draw.stageScan"));
  assert.ok(toasts.includes("d.draw.stageFinal"));
  assert.ok(toasts.includes("d.draw.stageReveal"));
  assert.ok(toasts.includes("verifyDrawProof"));
  assert.ok(toasts.includes("d.draw.proofVerified"));
  assert.ok(toasts.includes("d.draw.proofFailed"));
  assert.ok(toasts.includes("d.draw.beginReveal"));
  assert.ok(toasts.includes("d.draw.skip"));
  assert.ok(toasts.includes("winnerWallet(draw)"));
  assert.ok(toasts.includes("winnerAccount(draw)"));
  assert.ok(toasts.includes("whitespace-nowrap"));
  assert.ok(toasts.includes("/verify/${draw.roundId}"));
  assert.ok(demo.includes("winnerWalletAddress: DEMO_WALLET_ADDRESS"));
  assert.ok(demo.includes("winnerAccount: user.username"));
  assert.ok(store.includes("winnerWalletAddress: winnerRow?.walletAddress"));
  for (const dictionary of dictionaries) {
    for (const key of ["stageVerify", "stageScan", "stageFinal", "stageReveal", "proofChecking", "proofVerified", "proofFailed", "beginReveal", "skip", "close", "winnerAccount", "winningTicket"]) {
      assert.ok(dictionary.includes(`${key}:`), `${key} missing from dictionary`);
    }
  }

  assert.equal(winnerWallet({ winnerWalletAddress: "SOL_DEMO_WALLET_9999", winnerName: "demo_tester" }), "SOL_DEMO_WALLET_9999");
  assert.equal(winnerAccount({ winnerAccount: "demo_tester", winnerName: "demo_tester" }), "demo_tester");
});

test("selected ticket slots remain pending until confirmation and are sent with the purchase", async () => {
  const readSource = (relative) => readFile(new URL(relative, import.meta.url), "utf8");
  const pool = await readSource("../src/components/PoolBand.tsx");
  const grid = await readSource("../src/components/SignatureTicketGrid.tsx");
  const helper = await readSource("../src/lib/ticketSelection.ts");
  const api = await readSource("../src/app/api/tickets/buy/route.ts");
  const dictionaries = await Promise.all(
    ["en", "fa", "es", "ar", "tr", "ru"].map((locale) => readSource(`../src/i18n/dictionaries/${locale}.ts`)),
  );

  assert.match(pool, /onToggle=\{toggleSlot\}/);
  assert.match(pool, /purchaseSelected\(e\.currentTarget\)/);
  assert.match(pool, /buy\(pending\.count, activeTierCode, pending\.slots\)/);
  assert.match(pool, /d\.pool\.selectionNote/);
  assert.match(grid, /onToggle\(slot\)/);
  assert.match(grid, /ariaPressed=\{ticket \? undefined : selected\}/);
  assert.match(grid, /dataSlotState=\{status\}/);
  assert.match(helper, /globalThis\.crypto\.getRandomValues/);
  assert.match(api, /seedHash: result\.draw\.seedHash/);
  for (const dictionary of dictionaries) {
    for (const key of [
      "availability",
      "quantityTitle",
      "ticketGridLabel",
      "selectedSeats",
      "selectedNumbers",
      "totalCost",
      "sold",
      "selectionNote",
      "quickPick",
      "clearSelection",
      "purchaseSelected",
    ]) {
      assert.ok(dictionary.includes(`${key}:`), `${key} missing from a locale`);
    }
  }
});

test("winner reveal keeps a reachable close action and uses the round operational share", async () => {
  const readSource = (relative) => readFile(new URL(relative, import.meta.url), "utf8");
  const toasts = await readSource("../src/components/Toasts.tsx");
  const types = await readSource("../src/lib/types.ts");
  const store = await readSource("../src/lib/store.ts");
  const demo = await readSource("../src/lib/demoSession.ts");
  const api = await readSource("../src/app/api/tickets/buy/route.ts");
  const locales = ["en", "fa", "es", "ar", "tr", "ru"];

  const amounts = deriveTierAmounts({
    priceUsd: 1,
    capacity: 50,
    prizePercentage: 75,
    treasuryPercentage: 15,
    adminPercentage: 10,
  });
  assert.equal(amounts.admin, 5);
  assert.equal(amounts.fee, 12.5);

  assert.match(types, /adminGrossRevenue: number;/);
  assert.match(store, /adminGrossRevenue: amounts\.admin/);
  assert.match(demo, /adminGrossRevenue: adminContribution/);
  assert.match(api, /adminGrossRevenue: result\.draw\.adminGrossRevenue/);
  assert.match(toasts, /usd\(draw\.adminGrossRevenue, locale\)/);
  assert.doesNotMatch(toasts, /usd\(draw\.fee, locale\)/);

  assert.match(toasts, /max-h-\[calc\(100dvh-2rem\)\]/);
  assert.match(toasts, /overflow-y-auto/);
  assert.match(toasts, /sticky top-0 z-20/);
  assert.match(toasts, /aria-label=\{d\.draw\.close\}/);
  assert.match(toasts, /onClick=\{closeDraw\}/);
  assert.match(toasts, /getElementById\("pool"\)\?\.scrollIntoView/);
  assert.doesNotMatch(toasts, /overflow-x-auto/);
  assert.match(toasts, /text-\[clamp\(0\.55rem,2\.6vw,0\.9rem\)\]/);
  assert.match(toasts, /max-w-\[22rem\]/);

  for (const locale of locales) {
    const dictionary = await readSource(`../src/i18n/dictionaries/${locale}.ts`);
    assert.match(dictionary, /close:/, `${locale} draw close label is missing`);
    if (locale === "es" || locale === "tr") {
      assert.doesNotMatch(dictionary, / \? /, `${locale} has a garbled separator`);
    }
  }
  const fa = await readSource("../src/i18n/dictionaries/fa.ts");
  assert.match(fa, /close: "بازگشت به استخر \/ بستن"/);
});

test("draw pacing stays in the 4-6s band and exposes stage progress", async () => {
  assert.ok(DRAW_STAGE_MS >= 4000);
  assert.ok(DRAW_STAGE_MS <= 6000);
  assert.equal(drawStageProgress(600, "verify"), 0.5);
  assert.equal(drawStageProgress(1200, "scan"), 0);
  assert.equal(drawStageProgress(4800, "decelerate"), 1);

  const toasts = await readFile(new URL("../src/components/Toasts.tsx", import.meta.url), "utf8");
  assert.ok(toasts.includes("drawStageProgress(elapsed, stage)"));
  assert.ok(toasts.includes("DRAW_STAGES.map("));
  assert.ok(toasts.includes("d.draw.skip"));
  assert.ok(!toasts.includes("serials.length < 2"));
});

test("round countdown clamps to 48-72h and renders English digits only", () => {
  const start = Date.UTC(2026, 0, 1);
  assert.equal(formatCountdown(start + ROUND_WINDOW_MAX_MS, start), "03d : 00h : 00m : 00s");
  assert.equal(formatCountdown(start + 48 * 3600_000 + 3600_000 + 120_000 + 3_000, start), "02d : 01h : 02m : 03s");
  assert.doesNotMatch(formatCountdown(start + ROUND_WINDOW_MAX_MS, start), /[۰-۹]/);
  assert.equal(roundWindowTarget(null, start) - start, ROUND_WINDOW_MAX_MS);
  assert.equal(roundWindowTarget(new Date(start + 1000).toISOString(), start) - start, ROUND_WINDOW_MIN_MS);
  assert.equal(ticketWindowTarget(new Date(start).toISOString(), new Date(start + 10 * 3600_000).toISOString()) - start, ROUND_WINDOW_MIN_MS);
  assert.equal(countdownUrgent(start + 30 * 60_000, start), true);
  assert.equal(countdownUrgent(start + 2 * 3600_000, start), false);
});

test("demo vault floor and USD signs stay intact for negative amounts", async () => {
  const vault = {
    adminWallet: "SOL_DEMO_TREASURY_9999",
    balance: 20,
    vaultFloor: 20,
    wheelCashBudget: 5,
    initialCapital: 20,
    totalFees: 0,
    totalPaid: 100,
    treasuryPaid: 0,
    roundsCompleted: 2,
    ticketsSold: 100,
    adminEarnings: 0,
    adminPaid: 0,
    ledgerStatus: "verified",
    feePending: 0,
    feePendingCount: 0,
  };
  const settled = demoVaultAfterDraw(vault, 7.5);
  assert.equal(settled.balance, 27.5);
  assert.equal(settled.vaultFloor, 27.5);
  assert.equal(settled.wheelCashBudget, 5);
  assert.equal(demoVaultAfterDraw(settled, -999).balance, 27.5);
  assert.equal(demoVaultAfterDraw(settled, -999).vaultFloor, 27.5);

  const formatSource = await readFile(new URL("../src/lib/format.ts", import.meta.url), "utf8");
  assert.ok(formatSource.includes("`-$${abs}` : `$${abs}`"));
  assert.ok(formatSource.includes('return "$0.00";'));
});

test("winner and ticket history live on their dedicated route", async () => {
  const readSource = (relative) => readFile(new URL(relative, import.meta.url), "utf8");
  const home = await readSource("../src/components/HomeOverview.tsx");
  const history = await readSource("../src/components/HistoryOverview.tsx");
  const spotlight = await readSource("../src/components/WinnerSpotlight.tsx");
  const pool = await readSource("../src/components/PoolBand.tsx");
  const tickets = await readSource("../src/components/MyTickets.tsx");

  assert.ok(home.includes("item.seedHash &&"));
  assert.ok(home.includes("item.approvedAt && item.settledAt"));
  assert.ok(home.includes("item.winningSerial !== \"-\""));
  assert.ok(home.includes("href(`/verify/${winner.roundId}`)"));
  assert.ok(history.includes("<WinnerSpotlight />"));
  assert.ok(history.includes("<WinnersHistory />"));
  assert.ok(spotlight.includes("d.spotlight.title"));
  assert.ok(spotlight.includes("winner.winningSerial"));
  assert.ok(spotlight.includes("formatLtrDate(settledAt)"));
  assert.ok(spotlight.includes("usd(winner.prize, locale)"));
  assert.ok(spotlight.includes('href(`/verify/${winner.roundId}`)'));
  assert.ok(spotlight.includes('unicodeBidi: "isolate"'));
  assert.ok(pool.includes("<RoundCountdown"));
  assert.ok(pool.includes("capacityReached={remaining === 0}"));
  assert.ok(tickets.includes("aria-expanded={open}"));
  assert.ok(tickets.includes("PAGE_SIZE = 6"));
  assert.ok(tickets.includes("TicketSerialRow"));
  assert.ok(tickets.includes("ticketWindowTarget("));
  assert.ok(tickets.includes("d.myTickets.search"));
  assert.ok(tickets.includes("d.myTickets.featured"));
  assert.ok(tickets.includes("<RoundCountdown"));
  for (const label of ["all", "active", "winning", "archive"]) {
    assert.ok(tickets.includes(`key: "${label}"`));
  }
});

test("winner spotlight uses explicit round split instead of the combined legacy fee", async () => {
  const winners = previewWinners(0);
  assert.equal(winners[0].roundId, 101);
  assert.equal(winners[0].prize, 37.5);
  assert.equal(winners[0].treasuryContribution, 7.5);
  assert.equal(winners[0].adminGrossRevenue, 5);
  assert.equal(winners[0].fee, 12.5);

  const preview = createPreviewState("fa", 0);
  assert.equal(preview.vault.totalFees, 82.5);
  assert.equal(preview.vault.adminEarnings, 55);
  assert.equal(preview.vault.roundsCompleted, 3);
  assert.equal(preview.vault.ticketsSold, 120);

  const spotlight = await readFile(new URL("../src/components/WinnerSpotlight.tsx", import.meta.url), "utf8");
  assert.match(spotlight, /winner\.treasuryContribution/);
  assert.match(spotlight, /winner\.adminGrossRevenue/);
  assert.doesNotMatch(spotlight, /winner\.fee \?\?/);
  assert.doesNotMatch(spotlight, /poolTotal - winner\.prize/);

  const store = await readFile(new URL("../src/lib/store.ts", import.meta.url), "utf8");
  assert.match(store, /treasuryContribution: w\.treasuryContribution/);
  assert.match(store, /adminGrossRevenue: w\.adminGrossRevenue/);
});

test("history guides signed-out visitors to connect while wallet stays focused on funds", async () => {
  const wallet = await readFile(new URL("../src/components/Wallet.tsx", import.meta.url), "utf8");
  const history = await readFile(new URL("../src/components/HistoryOverview.tsx", import.meta.url), "utf8");
  const connect = await readFile(new URL("../src/components/WalletConnect.tsx", import.meta.url), "utf8");

  assert.doesNotMatch(wallet, /<MyTickets \/>/);
  assert.match(wallet, /d\.wallet\.loginToSee/);
  assert.match(wallet, /d\.wc\.demoLogin/);
  assert.match(wallet, /onClick=\{openWalletConnect\}/);
  assert.match(history, /<MyTickets \/>/);
  assert.match(history, /<HistoryTransactions \/>/);
  assert.match(history, /openWalletConnect/);
  assert.match(connect, /const loginDemo = \(\) => \{/);
  assert.match(connect, /startDemoSession\(address\)/);
  assert.match(connect, /d\.wc\.demoLogin/);
});

test("dashboard labels ticket metrics accurately and separates demo results from verified wins", async () => {
  const readSource = (relative) => readFile(new URL(relative, import.meta.url), "utf8");
  const dashboard = await readSource("../src/components/DashboardOverview.tsx");
  const ticketDetails = await readSource("../src/components/TicketDetails.tsx");
  const store = await readSource("../src/lib/store.ts");

  assert.match(dashboard, /MAX_USER_TICKET_RECORDS = 50/);
  assert.match(dashboard, /tickets\.length >= MAX_USER_TICKET_RECORDS/);
  assert.match(dashboard, /demo \? 0 : tickets\.filter\(\(ticket\) => ticket\.status === "winner"\)\.length/);
  assert.match(dashboard, /d\.myTickets\.totalTickets/);
  assert.match(dashboard, /d\.myTickets\.activeTickets/);
  assert.match(dashboard, /d\.myTickets\.verifiedWins/);
  assert.match(dashboard, /demo \? d\.wallet\.bodyDemo : d\.homePage\.ledgerNote/);
  assert.match(dashboard, /d\.myTickets\.ticketSnapshotNote/);
  assert.match(dashboard, /<TicketSerialRow/);
  assert.match(dashboard, /grid-cols-2 gap-3 xl:grid-cols-4/);
  assert.match(dashboard, /className="mt-8 lg:hidden"/);
  assert.match(ticketDetails, /d\.ticket\.inspect/);
  assert.match(ticketDetails, /d\.ticket\.copy/);

  assert.match(store, /\.orderBy\(desc\(tickets\.id\)\)\s*\.limit\(50\)/);
  assert.match(store, /normalizeRoundStatus\(ticketRound\.status\) !== ROUND_STATUSES\.SETTLED/);
  assert.match(store, /ticket\.ticketSerial === ticketRound\.winningSerial\s*\?\s*"winner"/);
});

test("dashboard ticket status translates settled non-winners accurately in Persian", async () => {
  const readSource = (relative) => readFile(new URL(relative, import.meta.url), "utf8");
  const dashboard = await readSource("../src/components/DashboardOverview.tsx");
  const ticketDetails = await readSource("../src/components/TicketDetails.tsx");
  const store = await readSource("../src/lib/store.ts");
  const persian = await readSource("../src/i18n/dictionaries/fa.ts");

  assert.ok(dashboard.includes("status: latestTicket.status,"));
  assert.ok(ticketDetails.includes('const statusKey = ticket.status ?? "sold";'));
  assert.ok(ticketDetails.includes('(d.ticket.statusLabels as Record<string, string>)[statusKey] ?? statusKey'));
  assert.ok(store.includes('normalizeRoundStatus(ticketRound.status) !== ROUND_STATUSES.SETTLED'));
  assert.ok(store.includes('ticket.ticketSerial === ticketRound.winningSerial'));
  assert.ok(store.includes(': "lost",'));
  assert.ok(store.includes('normalizeRoundStatus(row.status) !== ROUND_STATUSES.APPROVED) return null;'));
  assert.ok(store.includes('!row.winnerId || !row.winnerName || !row.winningSerial || !row.approvedAt'));
  assert.ok(store.includes('verifyStoredDraw(row, roundTickets, roundTickets.length)'));
  assert.match(persian, /lost: "برنده نشد"/);
});
