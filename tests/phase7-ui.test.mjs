import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { en } from "../src/i18n/dictionaries/en.ts";
import { fa } from "../src/i18n/dictionaries/fa.ts";
import { es } from "../src/i18n/dictionaries/es.ts";
import { ar } from "../src/i18n/dictionaries/ar.ts";
import { tr } from "../src/i18n/dictionaries/tr.ts";
import { ru } from "../src/i18n/dictionaries/ru.ts";
import { WHEEL_SECTORS } from "../src/lib/wheel.ts";
import { WINNER_AMOUNTS_BY_CODE } from "../src/lib/tierMath.ts";
import { payoutShareTokens } from "../src/lib/payoutShares.ts";
import { selectNonLiveRound } from "../src/lib/roundSource.ts";
import { resolveTicketSlots } from "../src/lib/ticketSlots.ts";
import { ticketGridThemeForTier } from "../src/lib/ticketGridThemes.ts";

async function read(relative) {
  return readFile(new URL(relative, import.meta.url), "utf8");
}

const locales = { en, fa, es, ar, tr, ru };
const wheelAmounts = WHEEL_SECTORS.map((sector) => sector.value);
const minWheelAmount = Math.min(...wheelAmounts);
const maxWheelAmount = Math.max(...wheelAmounts);
const minWheelLabel = minWheelAmount.toFixed(2);
const maxWheelLabel = maxWheelAmount.toFixed(2);

const persianDigits = "۰۱۲۳۴۵۶۷۸۹";

const amountTokenPattern =
  /(?<![\d.,٫٬۰-۹])(?:\$\s*[\d۰-۹]+(?:[.,٫][\d۰-۹]+)?|[\d۰-۹]+(?:[.,٫][\d۰-۹]+)?\s*\$|[\d۰-۹]+(?:[.,٫][\d۰-۹]+)?\s*دلار)(?![\d۰-۹])/gu;

function parseAmountToken(token) {
  const normalized = token
    .replace(/[۰-۹]/g, (digit) => String(persianDigits.indexOf(digit)))
    .replace(/[٫,]/g, ".")
    .replace(/[\s$دلار]/g, "");
  return Number(normalized);
}

function amountTokens(text) {
  return [...text.matchAll(amountTokenPattern)].map((match) => ({
    token: match[0],
    value: parseAmountToken(match[0]),
  }));
}

function wheelDescriptionStrings(dict) {
  return [
    ["wheel.body", dict.wheel.body],
    ["how.steps[1].d", dict.how.steps[1].d],
    ["faq.items[0].a", dict.faq.items[0].a],
    ["prizes.rows[1].amount", dict.prizes.rows[1].amount],
    ["prizes.rows[1].how", dict.prizes.rows[1].how],
    ["prizes.rows[1].when", dict.prizes.rows[1].when],
  ];
}

function assertWheelDescriptionRange(text, label) {
  const amounts = amountTokens(text);
  if (amounts.length === 0) return;

  if (amounts.length >= 2) {
    assert.ok(
      amounts.some((amount) => amount.value === minWheelAmount),
      `${label} does not include the configured minimum ${minWheelLabel}`,
    );
    assert.ok(
      amounts.some((amount) => amount.value === maxWheelAmount),
      `${label} does not include the configured maximum ${maxWheelLabel}`,
    );
  }
  assert.ok(
    amounts.every((amount) => amount.value >= minWheelAmount && amount.value <= maxWheelAmount),
    `${label} contains a wheel amount outside the configured limits`,
  );
}

function assertWheelAmountsWithinConfiguredRange(dict, label) {
  for (const [path, text] of wheelDescriptionStrings(dict)) {
    assertWheelDescriptionRange(text, `${label}.${path}`);
  }
}

test("all locales expose the tier copy", () => {
  const expected = Object.keys(en.tiers).sort();
  assert.deepEqual(Object.keys(fa.tiers).sort(), expected);
  assert.deepEqual(Object.keys(es.tiers).sort(), expected);
  assert.deepEqual(Object.keys(ar.tiers).sort(), expected);
  assert.deepEqual(Object.keys(tr.tiers).sort(), expected);
  assert.deepEqual(Object.keys(ru.tiers).sort(), expected);
  assert.equal(fa.tiers.title, "سطوح بلیط");
  assert.equal(en.tiers.current, "Current");
});

test("duplicate Silver purchase confirmation submits only one request", async () => {
  const pool = await read("../src/components/PoolBand.tsx");

  assert.match(pool, /const purchaseInFlightRef = useRef\(false\)/);
  assert.match(
    pool,
    /if \(!confirmPurchase \|\| purchaseInFlightRef\.current\) return;/,
  );
  assert.match(pool, /purchaseInFlightRef\.current = true;/);
  assert.match(pool, /setConfirmPurchase\(null\)/);
  assert.match(pool, /setBusy\(true\)/);
  assert.match(pool, /await buy\(pending\.count, activeTierCode, pending\.slots\)/);
  assert.match(pool, /purchaseInFlightRef\.current = false;/);
  assert.match(pool, /setBusy\(false\)/);
  assert.match(pool, /disabled=\{busy\} aria-busy=\{busy\}/);
  assert.match(pool, /onClick=\{\(\) => setConfirmPurchase\(null\)\} disabled=\{busy\}/);
  assert.match(pool, /setBusy\(true\)[\s\S]*await buy\(pending\.count, activeTierCode, pending\.slots\)/);
  assert.match(pool, /finally \{[\s\S]*purchaseInFlightRef\.current = false;[\s\S]*setBusy\(false\);[\s\S]*setConfirmPurchase\(null\);/);
  assert.match(pool, /buy\(pending\.count, activeTierCode, pending\.slots\)/);
});

test("public buy flow carries the selected tier", async () => {
  const provider = await read("../src/components/AppProvider.tsx");
  const pool = await read("../src/components/PoolBand.tsx");
  const buyRoute = await read("../src/app/api/tickets/buy/route.ts");
  const store = await read("../src/lib/store.ts");
  assert.match(provider, /buy: \(count: number, tierCode\?: string, slots\?: number\[\]\)/);
  assert.match(provider, /post\("\/api\/tickets\/buy", \{ count, tierCode, slots \}\)/);
  assert.match(pool, /activeTierCode = selectedTierCode \|\| defaultRound/);
  assert.match(pool, /await buy\(pending\.count, activeTierCode, pending\.slots\)/);
  assert.match(pool, /purchase\(selectionSummary\.selectedCount, btn, selectedSlots\)/);
  assert.match(buyRoute, /tierSelector, body\.slots\)/);
  assert.match(store, /resolveTicketSlots\(/);
  assert.match(store, /slotNumber: ticket\.slotNumber/);
  const tiers = await read("../src/components/TierCards.tsx");
  assert.match(tiers, /setSelectedTierCode\(code\)/);
  assert.match(tiers, /tiers\.map\(\(tier\) =>/);
});

test("ticket purchases keep chosen non-consecutive slots and reject unavailable slots", () => {
  assert.deepEqual(resolveTicketSlots(20, [1, 2, 4, 8], 3, [7, 3, 5]), [3, 5, 7]);
  assert.deepEqual(resolveTicketSlots(20, [1, 2, 5], 3), [3, 4, 6]);
  assert.equal(resolveTicketSlots(20, [1, 3], 2, [3, 4]), null);
  assert.equal(resolveTicketSlots(20, [1, 3], 2, [4, 4]), null);
  assert.equal(resolveTicketSlots(20, [1, 3], 2, [4, 21]), null);
});

test("tier-specific round state endpoint is public and sanitized", async () => {
  const route = await read("../src/app/api/rounds/state/route.ts");
  const store = await read("../src/lib/store.ts");
  assert.match(route, /limitByIp\("state", 120\)/);
  assert.match(route, /\/\^\[A-Za-z0-9_\]\{2,64\}\$\/\.test\(raw\)/);
  assert.match(route, /getState\(tierCode\)/);
  assert.match(store, /export async function getState\(tierSelector\?: string \| number\)/);
  assert.match(store, /resolveTierConfig\(db, tierSelector, true\)/);
});

test("hero and pool show active-tier economics instead of global config", async () => {
  const pool = await read("../src/components/PoolBand.tsx");
  const hero = await read("../src/components/Hero.tsx");
  assert.match(pool, /selectedTier\?\.priceUsd/);
  assert.match(pool, /selectedTier\?\.prize/);
  assert.match(pool, /payoutVars\(\s*selectedTier \?\?/);
  assert.match(pool, /treasury: round\?\.treasuryContribution/);
  assert.match(pool, /admin: state\?\.config\.adminGrossRevenuePerRound/);
  assert.match(hero, /selectedTierCode/);
  assert.match(hero, /activeTierCode/);
  assert.match(hero, /tiers\[0\]/);
  assert.match(hero, /tier \? usd\(tier\.prize, locale\)/);
});

test("all locales expose the shared homepage UI copy", async () => {
  const expected = Object.keys(en.ui).sort();
  const expectedHomePage = Object.keys(en.homePage).sort();
  assert.deepEqual(Object.keys(fa.ui).sort(), expected);
  assert.deepEqual(Object.keys(es.ui).sort(), expected);
  assert.deepEqual(Object.keys(ar.ui).sort(), expected);
  assert.deepEqual(Object.keys(tr.ui).sort(), expected);
  assert.deepEqual(Object.keys(ru.ui).sort(), expected);
  assert.deepEqual(Object.keys(fa.homePage).sort(), expectedHomePage);
  assert.deepEqual(Object.keys(es.homePage).sort(), expectedHomePage);
  assert.deepEqual(Object.keys(ar.homePage).sort(), expectedHomePage);
  assert.deepEqual(Object.keys(tr.homePage).sort(), expectedHomePage);
  assert.deepEqual(Object.keys(ru.homePage).sort(), expectedHomePage);
  for (const [label, dict] of Object.entries(locales)) {
    const isFa = label === "fa";
    assert.equal(dict.ui.balanceOnchain, isFa ? "روی بلاکچین" : "ON-CHAIN");
    assert.equal(dict.ui.balanceLedger, isFa ? "دفترکل داخلی" : "INTERNAL LEDGER");
    assert.equal(
      dict.ui.balanceDemo.replace(/\u200c/g, ""),
      isFa ? "شبیهسازی/دمو" : "SIMULATED/DEMO",
    );
  }
  const balanceStatus = await read("../src/lib/balanceStatus.ts");
  assert.match(balanceStatus, /ONCHAIN: "ON-CHAIN"/);
  assert.match(balanceStatus, /LEDGER: "INTERNAL LEDGER"/);
  assert.match(balanceStatus, /DEMO: "SIMULATED\/DEMO"/);
  const badge = await read("../src/components/BalanceBadge.tsx");
  assert.match(badge, /data-balance-source=\{SOURCE_BY_KIND\[kind\]\}/);
  assert.match(badge, /aria-label=\{`\$\{ARIA_PREFIX\[locale\]\}: \$\{label\}`\}/);
});

test("homepage branding and visible Persian typography use BETX copy", async () => {
  const logo = await read("../src/components/Logo.tsx");
  const footer = await read("../src/components/Sections.tsx");
  assert.doesNotMatch(logo, /LUCKY POOL/i);
  assert.match(logo, />\s*BETX\s*<\/span>/);
  assert.match(footer, /\{d\.footer\.pool\}/);
  assert.equal(en.footer.pool, "BETX Pools");

  const visiblePersian = `${fa.wheel.oddsNote} ${fa.footer.tags.join(" ")}`;
  assert.match(visiblePersian, /پاداش‌ها/);
  assert.match(visiblePersian, /می‌شوند/);
  assert.match(visiblePersian, /قابل راستی‌آزمایی/);
  assert.doesNotMatch(visiblePersian, /پاداشها|میشوند|قابلراستیآزمایی/);
});

test("homepage metadata, footer copy, and winner states stay factual across locales", async () => {
  const home = await read("../src/components/HomeOverview.tsx");
  const footer = await read("../src/components/Sections.tsx");
  const page = await read("../src/app/[locale]/(platform)/page.tsx");
  const rootLayout = await read("../src/app/layout.tsx");
  const site = await read("../src/lib/site.ts");
  const ogImage = await read("../src/app/og.png/route.tsx");

  for (const [locale, dict] of Object.entries(locales)) {
    assert.equal(dict.meta.title, `BETX | ${dict.homePage.headline}`, `${locale} metadata headline differs`);
    assert.doesNotMatch(dict.meta.description, /\{(?:price|capacity)\}/, `${locale} SEO description has tier-dependent placeholders`);
    assert.doesNotMatch(dict.footer.about, /\{capacity\}|(?:20|50)[ -]ticket/i, `${locale} footer claims a fixed capacity`);
  }

  assert.match(page, /title: d\.meta\.title, description: d\.meta\.description/);
  assert.match(rootLayout, /title: "BETX \| Every choice, with transparency\."/);
  assert.doesNotMatch(rootLayout, /One ticket\. One chance/);
  assert.match(site, /openGraph:[\s\S]*title: t,[\s\S]*description: desc/);
  assert.match(site, /twitter:[\s\S]*title: t,[\s\S]*description: desc/);
  assert.match(site, /alt: "BETX — Every choice, with transparency\."/);
  assert.match(ogImage, /Every choice, with transparency\./);
  assert.match(footer, /\{d\.footer\.about\}/);
  assert.match(home, /return proofAvailable && Boolean\(item\.approvedAt && item\.settledAt\)/);
  assert.doesNotMatch(home, /demo \|\| Boolean\(item\.approvedAt/);
  assert.match(home, /winner && demo \?[\s\S]{0,180}d\.homePage\.demoResult/);
  assert.match(home, /data-winner-empty-state/);
  assert.match(home, /href=\{href\("\/verify"\)\}/);
  assert.doesNotMatch(home, /d\.wc\.demoBadge/);
});

test("localized wheel copy matches the wheel sectors", () => {
  assert.ok(WHEEL_SECTORS.length > 0);
  assert.equal(minWheelLabel, "0.05");
  assert.equal(maxWheelLabel, "1.00");
  const expectedPrizeRowAmount = `$${minWheelLabel} – $${maxWheelLabel}`;

  for (const [label, dict] of Object.entries(locales)) {
    assert.equal(dict.prizes.rows[1].amount, expectedPrizeRowAmount);
    assertWheelAmountsWithinConfiguredRange(dict, label);
  }
});

test("wheel cards render every configured prize value", async () => {
  const wheel = await read("../src/components/Wheel.tsx");
  assert.match(wheel, /new Set\(sectors\.map\(\(s\) => s\.value\)\)/);
  assert.match(wheel, /sort\(\(a, b\) => a - b\)/);
  assert.match(wheel, /lg:grid-cols-5/);
  for (const [label, dict] of Object.entries(locales)) {
    for (const key of ["tierBase", "tierSilver", "tierGold", "tierPremium", "tierJackpot"]) {
      assert.ok(dict.wheel[key], `${label}.wheel.${key} is missing`);
    }
  }
});

test("wheel slice labels stay upright and LTR-safe before and after a spin", async () => {
  const wheel = await read("../src/components/Wheel.tsx");
  assert.match(wheel, /const labelR = 61/);
  assert.match(wheel, /const uprightRotation = svgNumber\(-\(rotation % 360\)\)/);
  assert.match(wheel, /<g transform=\{`rotate\(\$\{uprightRotation\} \$\{lx\} \$\{ly\}\)/);
  assert.match(wheel, /direction="ltr"/);
  assert.match(wheel, /unicodeBidi: "isolate"/);
  assert.match(wheel, /\$\{money\(s\.value\)\}/);
  assert.doesNotMatch(wheel, /دلار/);
  assert.doesNotMatch(wheel, /formatCurrency\(s\.value, locale\)/);
  assert.match(wheel, /const step =\s*\(360 - \(\(rotation \+ sectorIndex \* sliceAngle \+ sliceAngle \/ 2\) % 360\)\) %\s*360;/);
});

test("all locales expose wallet-scoped wheel lock guidance", async () => {
  const wheel = await read("../src/components/Wheel.tsx");
  const expectedWheel = Object.keys(en.wheel).sort();
  const expectedErrors = Object.keys(en.errors).sort();

  for (const [label, dict] of Object.entries(locales)) {
    assert.deepEqual(Object.keys(dict.wheel).sort(), expectedWheel, `${label}.wheel keys differ`);
    assert.deepEqual(Object.keys(dict.errors).sort(), expectedErrors, `${label}.errors keys differ`);
    assert.ok(dict.wheel.lockedTitle, `${label}.wheel.lockedTitle is missing`);
    assert.ok(dict.wheel.lockedBody, `${label}.wheel.lockedBody is missing`);
    assert.ok(dict.wheel.referralLink, `${label}.wheel.referralLink is missing`);
    assert.ok(dict.wheel.copyLink, `${label}.wheel.copyLink is missing`);
    assert.ok(dict.wheel.copied, `${label}.wheel.copied is missing`);
    assert.ok(dict.wheel.statusWelcomeUsed, `${label}.wheel.statusWelcomeUsed is missing`);
    assert.ok(dict.wheel.statusReferralReady, `${label}.wheel.statusReferralReady is missing`);
    assert.ok(dict.wheel.statusWaitingPurchase, `${label}.wheel.statusWaitingPurchase is missing`);
    assert.ok(dict.errors.spinLocked, `${label}.errors.spinLocked is missing`);
  }

  assert.match(wheel, /walletReferralUrl\(code, origin, state\?\.config\?\.botUsername \?\? null\)/);
  assert.match(wheel, /locked \? \(/);
  assert.match(wheel, /d\.wheel\.referralLink/);
  assert.match(wheel, /d\.errors\.spinLocked/);
  assert.doesNotMatch(wheel, /user\.nextSpinAt/);
});

test("single-winner split copy keeps approval without duplicating a 20-ticket footnote", () => {
  for (const [label, dict] of Object.entries({ en, fa })) {
    assert.match(dict.pool.money3, /approv|review|تأیید|بررسی/, `${label}.pool.money3 must mention approval`);
    assert.match(dict.prizes.rows[4].amount, /\$37\.50|۳۷٫۵۰/, `${label}.prizes.rows[4] must state the single-winner split`);
    assert.match(dict.faq.items[1].a, /admin|Manager|سیستمی BETX/, `${label}.faq.items[1].a must mention approval`);
    assert.match(dict.board.autoDrawNote, /admin|Manager|سیستمی BETX/, `${label}.board.autoDrawNote must mention approval`);
  }
});

test("Persian copy uses BETX wording and dollar amounts with LTR digits", () => {
  const copy = JSON.stringify(fa);
  assert.doesNotMatch(copy, /Manager|مدیر/);
  assert.match(copy, /\$\d/);
  assert.doesNotMatch(copy, /دلار/);
  assert.doesNotMatch(copy, /[۰-۹][٫۰-۹]*\s*\$/);
  assert.doesNotMatch(copy, /مند\s*سطح/);
  assert.doesNotMatch(copy, /MULTI-TICKET BOOST/);
  assert.doesNotMatch(copy, /واریز و برداشت در حالت تعمیرات/);
  assert.doesNotMatch(copy, /دور پایه ۲۰ بلیطی/);
  assert.doesNotMatch(copy, /استخرشان بدون برنده/);
  assert.match(copy, /خرید چندگانه/);
  assert.equal(fa.pool.boostLabel, "{n} بلیط · {amount}");
  assert.match(fa.footer.license, /زنجیره\u200cای/);
  assert.equal(fa.phase2.tiers.kicker, "سطوح شفاف");
});

test("all dictionaries are free of placeholder question marks", () => {
  for (const [label, dict] of Object.entries(locales)) {
    assert.doesNotMatch(JSON.stringify(dict), /\?{2,}/, `${label} contains garbled copy`);
  }
  assert.match(fa.prizes.rows[4].how, /\{winnerShare\}/);
  assert.match(fa.prizes.rows[4].how, /\{treasuryShare\}/);
  assert.match(fa.prizes.rows[4].how, /\{adminShare\}/);
  assert.match(fa.wc.demoWalletNote, /1,000 USDC/);
  assert.match(ar.draw.stageVerify, /التحقق/);
  assert.match(ru.draw.stageVerify, /проверка/);
});

test("wheel-copy guard rejects stale Turkish prize variants", () => {
  const staleBodies = [
    "$0.10 ile $5.00",
    "0,10$ ile 5,00$",
    "$ 0,10 ile $ 5,00",
    "0,10 $ – 5,00 $",
  ];

  for (const body of staleBodies) {
    const stale = { ...tr, wheel: { ...tr.wheel, body } };
    assert.throws(
      () => assertWheelDescriptionRange(body, "tr.wheel.body"),
      /configured|wheel amount/,
    );
  }
});

test("settlement copy no longer claims automated BETX verification", () => {
  assert.doesNotMatch(JSON.stringify(en), /automated BETX verification|BETX platform fee/i);
  assert.doesNotMatch(JSON.stringify(fa), /خودکار سیستم BETX|کارمزد پلتفرم BETX/);
});

test("legal copy states pre-launch status without unconfigured licence text", async () => {
  const legal = await read("../src/i18n/legal.ts");
  const legalPage = await read("../src/components/LegalPage.tsx");
  const staleLicenceCopy = new RegExp(["Licensing", "information", "is not configured"].join(" "));
  assert.doesNotMatch(legal, staleLicenceCopy);
  assert.doesNotMatch(legal, /licensing jurisdiction|first golden-ticket purchase/);
  assert.match(legal, /Status: Pre-launch \/ Preview mode \(real-money deposits and withdrawals are currently disabled\)/);
  assert.match(legal, /where online prize draws or the service are prohibited by local law/);
  assert.match(legal, /governed by applicable laws as specified by the operator/);
  assert.match(legal, /first qualifying ticket purchase/);
  assert.doesNotMatch(JSON.stringify(locales), staleLicenceCopy);
  assert.match(legalPage, /d\.compliance\.legalStatus/);
  for (const [label, dict] of Object.entries(locales)) {
    assert.ok(dict.compliance.legalStatus, `${label}.compliance.legalStatus is missing`);
    assert.match(dict.compliance.legalStatus, /support\.betx@gmail\.com/);
  }
});

test("draw proof copy describes commit-reveal HMAC without external randomness claims", async () => {
  for (const [label, dict] of Object.entries(locales)) {
    assert.match(dict.pool.transparencyLive, /SHA-256/, `${label}.pool.transparencyLive must name SHA-256`);
    assert.match(dict.pool.transparencyLive, /HMAC-SHA256/, `${label}.pool.transparencyLive must name HMAC-SHA256`);
    assert.match(dict.faq.items[3].a, /SHA-256/, `${label}.faq.items[3].a must name SHA-256`);
    assert.match(dict.faq.items[3].a, /HMAC-SHA256/, `${label}.faq.items[3].a must name HMAC-SHA256`);
  }
  assert.doesNotMatch(JSON.stringify(en), /Provably fair/);
  assert.doesNotMatch(JSON.stringify(en), /external randomness is used/i);
  const explorer = await read("../src/components/VerifyExplorer.tsx");
  assert.doesNotMatch(explorer, /PROVABLY FAIR/i);
  assert.match(explorer, /d\.ui\.fairHashTitle/);
});

test("live status and wallet copy distinguish ledger mode from enabled payments", async () => {
  for (const [label, dict] of Object.entries(locales)) {
    assert.ok(dict.ui.statusLedger, `${label}.ui.statusLedger is missing`);
    assert.ok(dict.wallet.bodyPaymentsPaused, `${label}.wallet.bodyPaymentsPaused is missing`);
    assert.ok(dict.wc.paymentsPausedBadge, `${label}.wc.paymentsPausedBadge is missing`);
    assert.ok(dict.board.historyPending, `${label}.board.historyPending is missing`);
    assert.match(dict.phase2.jackpot.note, /80|۸۰|٨٠/, `${label} jackpot note must name the 80 portion`);
  }

  const hero = await read("../src/components/Hero.tsx");
  const wallet = await read("../src/components/Wallet.tsx");
  const header = await read("../src/components/Header.tsx");
  const deposit = await read("../src/components/DepositCard.tsx");
  const winners = await read("../src/components/WinnersHistory.tsx");
  const jackpot = await read("../src/components/WeeklyJackpotWidget.tsx");
  assert.match(hero, /d\.ui\.statusLedger/);
  assert.match(wallet, /d\.wallet\.bodyPaymentsPaused/);
  assert.match(wallet, /d\.wc\.paymentsPausedBadge/);
  assert.match(wallet, /isPreview/);
  assert.match(header, /isPreview/);
  assert.match(deposit, /cfg\?\.paymentsEnabled === false/);
  assert.match(winners, /d\.board\.historyPending/);
  assert.match(jackpot, /aria-describedby="jackpot-estimate-note"/);
});

test("og image is generated instead of referencing a missing asset", async () => {
  const route = await read("../src/app/og.png/route.tsx");
  assert.match(route, /ImageResponse/);
  assert.match(route, /width: 1200, height: 630/);
});

test("homepage status banners and labels use localized copy", async () => {
  const banner = await read("../src/components/MaintenanceBanner.tsx");
  const shell = await read("../src/components/PlatformShell.tsx");
  const navigation = await read("../src/components/PlatformNavigation.tsx");
  const hero = await read("../src/components/Hero.tsx");
  const header = await read("../src/components/Header.tsx");
  assert.match(banner, /message: string/);
  assert.doesNotMatch(banner, /BETX is in maintenance mode/);
  assert.match(shell, /message=\{d\.ui\.maintenanceBanner\}/);
  assert.match(hero, /d\.ui\.statusOnline/);
  assert.doesNotMatch(hero, />ONLINE</);
  assert.doesNotMatch(header, /mobile-nav/);
  assert.match(navigation, /aria-current=\{active \? "page" : undefined\}/);
  assert.match(navigation, /aria-label=\{d\.ui\.navigation\}/);
  assert.match(header, /dir=\{dir\}/);
});

test("all locales expose the phase 2 tier, transparency, jackpot, referral and wheel copy", () => {
  const expectedTiers = Object.keys(en.phase2.tiers).sort();
  const expectedTransparency = Object.keys(en.phase2.transparency).sort();
  const expectedJackpot = Object.keys(en.phase2.jackpot).sort();
  const expectedReferral = Object.keys(en.phase2.referral).sort();
  const expectedWheel = Object.keys(en.phase2.wheel).sort();
  const expectedPlatformNav = Object.keys(en.platformNav).sort();

  for (const [label, dict] of Object.entries(locales)) {
    assert.equal(dict.nav.transparency.length > 0, true, `${label}.nav.transparency is empty`);
    assert.deepEqual(Object.keys(dict.phase2.tiers).sort(), expectedTiers);
    assert.deepEqual(Object.keys(dict.phase2.transparency).sort(), expectedTransparency);
    assert.deepEqual(Object.keys(dict.phase2.jackpot).sort(), expectedJackpot);
    assert.deepEqual(Object.keys(dict.phase2.referral).sort(), expectedReferral);
    assert.deepEqual(Object.keys(dict.phase2.wheel).sort(), expectedWheel);
    assert.deepEqual(Object.keys(dict.platformNav).sort(), expectedPlatformNav);
    assert.match(dict.phase2.tiers.refund, /72|۷۲|٧٢/, `${label} must disclose the 72h refund window`);
    assert.match(dict.phase2.referral.body, /2|۲|٢/, `${label} must disclose the 2% referral rate`);
    assert.match(dict.phase2.jackpot.body, /20|۲۰|٢٠/, `${label} must explain the 20% jackpot allocation`);
    assert.ok(dict.phase2.jackpot.settlementPending, `${label} must disclose that no weekly payout is confirmed`);
  }
});

test("seven tier winner tables match the published policy matrix", () => {
  assert.deepEqual(Object.keys(WINNER_AMOUNTS_BY_CODE).sort(), [
    "bronze_5",
    "diamond_100",
    "gold_25",
    "platinum_50",
    "silver_10",
    "starter_1",
    "vip_whale_200",
  ]);
  assert.deepEqual(WINNER_AMOUNTS_BY_CODE.starter_1, [37.5]);
  assert.deepEqual(WINNER_AMOUNTS_BY_CODE.vip_whale_200, [1600]);
});

test("phase 2 UI is wired to shared tier selection without financial side effects", async () => {
  const page = await read("../src/app/[locale]/(platform)/page.tsx");
  const home = await read("../src/components/HomeOverview.tsx");
  const pools = await read("../src/components/PoolsOverview.tsx");
  const provider = await read("../src/components/AppProvider.tsx");
  const cards = await read("../src/components/TierCards.tsx");
  const transparency = await read("../src/components/TransparencyPanel.tsx");
  const jackpot = await read("../src/components/WeeklyJackpotWidget.tsx");
  const jackpotRoute = await read("../src/app/[locale]/(platform)/jackpot/page.tsx");
  const treasury = await read("../src/components/TreasuryOverview.tsx");
  const wallet = await read("../src/components/Wallet.tsx");
  const deposit = await read("../src/components/DepositCard.tsx");
  const invite = await read("../src/components/Sections.tsx");
  const wheel = await read("../src/components/Wheel.tsx");
  const store = await read("../src/lib/store.ts");

  assert.match(page, /<HomeOverview \/>/);
  assert.match(home, /item\.approvedAt && item\.settledAt/);
  assert.match(home, /data-winner-empty-state/);
  assert.match(home, /href=\{href\("\/verify"\)\}/);
  assert.match(store, /isNotNull\(rounds\.approvedAt\)/);
  assert.match(store, /isNotNull\(rounds\.settledAt\)/);
  assert.match(pools, /<TierCards onSelectTier=/);
  assert.doesNotMatch(pools, /PlatformPageHeading|<h1/);
  assert.doesNotMatch(pools, /<PoolBand|<Prizes/);
  assert.ok(pools.includes("router.push(href(`/pools/${encodeURIComponent(code)}`))"));
  assert.match(provider, /selectedTierCode: string/);
  assert.match(cards, /setSelectedTierCode\((code|tier\.code)\)/);
  assert.match(cards, /maintenance \? c\.actionDisabled/);
  assert.doesNotMatch(cards, /buy\(/);
  assert.match(transparency, /seedHash/);
  assert.match(transparency, /<OnchainTreasury demo=\{isPreview \|\| demoEnabled\} compact \/>/);
  assert.match(jackpot, /allocateVault\(grossCents\)/);
  assert.match(jackpot, /c\.settlementPending/);
  assert.match(jackpotRoute, /platformPageMetadata\(params, "\/jackpot", \(dict\) => dict\.platformNav\.jackpot\)/);
  assert.match(jackpotRoute, /<WeeklyJackpotWidget \/>/);
  assert.ok(treasury.indexOf("<VaultCandleChart") < treasury.indexOf("<TransparencyPanel"), "chart should precede treasury details");
  assert.doesNotMatch(jackpot, /weeklyJackpotSplit|nextSundayUtc|resetIn|c\.winner/);
  assert.match(wallet, /disabled=\{busy !== null \|\| dataUnavailable \|\| maintenance\}/);
  assert.match(deposit, /d\.wc\.comingSoonToast/);
  assert.match(deposit, /!paymentsReady \|\| maintenance/);
  assert.match(invite, /d\.phase2\.referral\.body/);
  assert.match(wheel, /d\.phase2\.wheel\.consolationBody/);
});

test("pool tier selection opens its dedicated detail and purchase page", async () => {
  const tiers = await read("../src/components/TierCards.tsx");
  const detail = await read("../src/components/PoolDetail.tsx");
  const poolBand = await read("../src/components/PoolBand.tsx");
  const route = await read("../src/app/[locale]/(platform)/pools/[level]/page.tsx");

  assert.match(tiers, /onSelectTier\(code\)/);
  assert.match(detail, /<h1[^>]*>\{tier\.name\}<\/h1>/);
  assert.match(detail, /<PoolBand \/>/);
  assert.match(poolBand, /\(\[1, 3, 5\] as const\)\.map/);
  assert.match(route, /<PoolDetail level=\{level\} \/>/);
});

test("pool cards distinguish demo data, use authoritative amounts, and avoid false zero-sales claims", async () => {
  const cards = await read("../src/components/TierCards.tsx");
  const store = await read("../src/lib/store.ts");
  const tierMath = await read("../src/lib/tierMath.ts");

  assert.match(cards, /data-data-mode=\{isPreview \? "demo" : "live"\}/);
  assert.match(cards, /isPreview \? d\.ui\.statusDemo : d\.ui\.statusOnline/);
  assert.match(cards, /const priceUsd = tier\.priceUsd/);
  assert.doesNotMatch(cards, /activeRound\.priceUsd/);
  assert.match(cards, /const prizeAmount = usesActiveRound && activeRound \? activeRound\.prize : tier\.prize/);
  assert.doesNotMatch(cards, /winnerAmountsForTier/);
  assert.match(cards, /Boolean\(live\?\.roundId\)/);
  assert.match(cards, /const sold = hasRoundProgress[\s\S]*?: null/);
  assert.match(cards, /Math\.max\(0, capacity - activeRound\.sold\)/);
  assert.match(cards, /live\?\.remaining/);
  assert.match(cards, /tier\.prizePercentage/);
  assert.match(cards, /tier\.treasuryPercentage/);
  assert.match(cards, /tier\.adminPercentage/);
  assert.match(cards, /pct === null/);
  assert.match(cards, /aria-valuetext=/);
  assert.match(cards, /ticketGridThemeForTier\(tier\.code\)/);
  assert.match(cards, /aria-pressed=\{selected && !maintenance\}/);
  assert.match(cards, /onSelectTier\(code\)/);
  assert.doesNotMatch(cards, /previewProgress/);
  assert.match(cards, /selectNonLiveRound\(state, tier\.code, isDemoSession \? "demo" : "preview"\)/);
  assert.match(cards, /progressRowsFromApi/);
  assert.match(cards, /item\.seedHash === "PREVIEW-ONLY"/);
  assert.match(cards, /item\.seedHash === "DEMO-ONLY"/);
  assert.match(cards, /latestRequest/);
  assert.match(cards, /kyc && isPreview/);
  assert.doesNotMatch(cards, /c\.kycRequired/);
  assert.match(tierMath, /export const WINNERS_PER_POOL = 1/);
  assert.match(store, /winnerId/);
  assert.match(store, /winningSerial/);

  const tiers = await read("../src/i18n/dictionaries/fa.ts");
  assert.match(tiers, /body: "قیمت بلیت و درصدهای تخصیص از تنظیمات سطح می‌آیند؛ ظرفیت و فروش، در صورت وجود، از دور فعال خوانده می‌شوند/);
  assert.match(tiers, /prizes: "جایزهٔ پیش‌بینی‌شده در ظرفیت کامل"/);
  assert.match(tiers, /refund: "دورهای تکمیل‌نشده پس از پایان مهلت[\s\S]*مهلت مرجع: ۷۲ ساعت/);
  assert.doesNotMatch(tiers, /refund: "تضمین بازگشت وجه/);
  assert.match(tiers, /kycDemoTitle: "نشان شبیه‌سازی‌شدهٔ احراز هویت"/);
  assert.match(tiers, /خرید واقعی همچنان به احراز هویت نیاز دارد/);
  assert.doesNotMatch(tiers, /بلیط بیستم/);
  assert.match(fa.pool.body, /نتیجهٔ موقت پس از تکمیل ظرفیت/);
  assert.match(fa.pool.body, /یا پس از بسته‌شدن دور با حداقل \{minimumParticipants\} مشارکت‌کننده ثبت می‌شود/);
  assert.match(fa.pool.body, /جایزه پس از تکمیل فرایند بررسی و تأیید نهایی تسویه می‌شود/);
  assert.doesNotMatch(fa.pool.body, /با رسیدن به حداقل مشارکت/);
  assert.doesNotMatch(fa.pool.body, /تضمین|حتماً|قطعاً/);
  assert.match(tiers, /titleBefore: "برای تکمیل دور،"/);
});

test("non-live pool surfaces select the same source-matched round without displaying synthetic IDs", async () => {
  const tierCodes = [
    "starter_1",
    "bronze_5",
    "silver_10",
    "gold_25",
    "platinum_50",
    "diamond_100",
    "vip_whale_200",
  ];

  for (const [index, code] of tierCodes.entries()) {
    const previewRound = {
      id: index + 1,
      tierCode: code,
      seedHash: "PREVIEW-ONLY",
      sold: 5,
      capacity: 15,
      remaining: 10,
      closesAt: "2026-12-05T15:15:36.116Z",
    };
    const demoRound = {
      ...previewRound,
      seedHash: "DEMO-ONLY",
      sold: 0,
      remaining: 15,
      closesAt: "2026-12-05T12:57:18.250Z",
    };
    const previewState = { round: demoRound, demoTierRounds: { [code]: previewRound } };
    const demoState = { round: previewRound, demoTierRounds: { [code]: demoRound } };

    const selectedPreviewFromPreview = selectNonLiveRound(previewState, code, "preview");
    const selectedDemoFromPreview = selectNonLiveRound(previewState, code, "demo");
    const selectedDemoFromDemo = selectNonLiveRound(demoState, code, "demo");
    const selectedPreviewFromDemo = selectNonLiveRound(demoState, code, "preview");

    assert.equal(selectedPreviewFromPreview, previewRound);
    assert.equal(selectedDemoFromPreview, demoRound);
    assert.equal(selectedDemoFromDemo, demoRound);
    assert.equal(selectedPreviewFromDemo, previewRound);
    assert.equal(selectedPreviewFromPreview?.id, previewRound.id);
    assert.equal(selectedPreviewFromPreview?.closesAt, previewRound.closesAt);
    assert.equal(selectedPreviewFromPreview?.sold, 5);
    assert.equal(selectedPreviewFromPreview?.remaining, 10);
    assert.equal(selectedDemoFromPreview?.id, demoRound.id);
    assert.equal(selectedDemoFromPreview?.closesAt, demoRound.closesAt);
    assert.equal(selectedDemoFromPreview?.sold, 0);
    assert.equal(selectedDemoFromPreview?.remaining, 15);
    assert.equal(selectNonLiveRound({ round: demoRound }, code, "preview"), null);
    assert.equal(selectNonLiveRound({ round: previewRound }, code, "demo"), null);
  }

  const cards = await read("../src/components/TierCards.tsx");
  const pool = await read("../src/components/PoolBand.tsx");
  const provider = await read("../src/components/AppProvider.tsx");

  assert.match(provider, /const \[dataModeReady, setDataModeReady\] = useState\(!demoEnabled\)/);
  assert.match(cards, /selectNonLiveRound\(state, tier\.code, isDemoSession \? "demo" : "preview"\)/);
  assert.match(cards, /sold === null \? "—"/);
  assert.doesNotMatch(cards, /#\{n\(tier\.displayOrder\)\}/);
  assert.match(pool, /selectNonLiveRound\(state, activeTierCode, isDemoSession \? "demo" : "preview"\)/);
  assert.match(pool, /if \(!state \|\| !round \|\| !dataModeReady\)/);
  assert.match(pool, /const roundLabel = isPreview\s*\?\s*t\(d\.ui\.soldLeft/);
  assert.match(pool, /target=\{round\.closesAt \? Date\.parse\(round\.closesAt\) : 0\}/);
});

test("active tier card and jackpot balance read the shared live allocations", async () => {
  const cards = await read("../src/components/TierCards.tsx");
  const jackpot = await read("../src/components/WeeklyJackpotWidget.tsx");
  const transactions = await read("../src/components/HistoryTransactions.tsx");

  assert.match(cards, /const usesActiveRound = Boolean\([\s\S]*!isPreview[\s\S]*tier\.code === activeRound\.tierCode/);
  assert.match(cards, /const live = usesActiveRound \? null : visibleProgress\[tier\.code\]/);
  assert.match(cards, /usesActiveRound && activeRound\s*\n\s*\? \{ sold: activeRound\.sold, capacity: activeRound\.capacity \}/);
  assert.match(jackpot, /usd\(allocation\.jackpotCents \/ 100, locale\)/);
  assert.match(jackpot, /usd\(grossCents \/ 100, locale\)/);
  assert.doesNotMatch(jackpot, /usd\(allocation\.growthCents \/ 100, locale\)/);
  assert.match(fa.phase2.jackpot.growthBudget, /۲۰٪/);
  assert.match(transactions, /item\.roundId != null/);
  assert.match(transactions, /d\.wallet\.demoLotteryPrize/);
  assert.match(fa.wallet.demoLotteryPrize, /قرعه/);
  assert.match(fa.wallet.demoLotteryPrize, /\{round\}/);
  assert.notEqual(fa.wallet.demoLotteryPrize, fa.wallet.demoPrize);
});

test("tier progress endpoint is public, sanitized and rate-limited", async () => {
  const route = await read("../src/app/api/tiers/progress/route.ts");
  assert.match(route, /limitByIp\("state", 120\)/);
  assert.match(route, /listActiveTiers\(\)/);
  assert.match(route, /Cache-Control": "no-store"/);
  assert.doesNotMatch(route, /buy|withdraw|deposit|automation/);
});

test("pool page polish uses localized labels and ignores extension-only errors", async () => {
  const layout = await read("../src/app/layout.tsx");
  const hero = await read("../src/components/Hero.tsx");
  const pool = await read("../src/components/PoolBand.tsx");
  const deposit = await read("../src/components/DepositCard.tsx");
  const wallet = await read("../src/components/Wallet.tsx");
  const sections = await read("../src/components/Sections.tsx");

  const extensionFilter = await read("../src/components/DevErrorFilter.tsx");
  assert.match(layout, /DevErrorFilter/);
  assert.match(extensionFilter, /chrome-extension:\/\//);
  assert.match(extensionFilter, /useEffect/);
  assert.match(hero, /\$\{n\(1\)\}\/\$\{n\(/);
  assert.doesNotMatch(hero, /1\/\$\{n\(/);
  assert.match(pool, /d\.pool\.boostLabel/);
  assert.doesNotMatch(pool, /\[d\.tiers\.price/);
  assert.match(deposit, /\{usd\(a, locale\)\}/);
  assert.match(wallet, /placeholder=\{usd\(15, locale\)\}/);
  assert.match(sections, /formatPadded\(year, locale, 4\)/);
  assert.match(sections, /locale === "fa" \? d\.footer\.license : cfg\.license/);
});

test("public copy uses single-winner economics without legacy tier-one examples", () => {
  for (const [label, dict] of Object.entries(locales)) {
    const copy = JSON.stringify(dict);
    assert.doesNotMatch(copy, /Tier 1 example/i, `${label} must not describe a legacy Tier 1 example`);
    assert.doesNotMatch(copy, /50 tickets × \$1/, `${label} must not hardcode 50 × $1`);
  }
});

test("pool detail countdown uses the authoritative round close time", async () => {
  const pool = await read("../src/components/PoolBand.tsx");
  const countdown = await read("../src/components/RoundCountdown.tsx");
  assert.match(pool, /Date\.parse\(round\.closesAt\)/);
  assert.match(pool, /showWindow=\{false\}/);
  assert.match(pool, /d\.myTickets\.noCountdown/);
  assert.doesNotMatch(pool, /roundWindowTarget|formatDurationMinutes/);
  assert.match(countdown, /showWindow = true/);
  assert.equal(fa.roundClock.kicker, "زمان باقی‌مانده تا بسته‌شدن دور");
  assert.notEqual(fa.roundClock.kicker, "زمان قرعه‌کشی");
});

test("Gold detail economics, round identity, and participation threshold stay consistent", async () => {
  const demo = await read("../src/lib/demoSession.ts");
  const fallback = await read("../src/lib/previewFallback.ts");
  const pool = await read("../src/components/PoolBand.tsx");
  const payout = await read("../src/lib/payoutCopy.ts");

  assert.match(
    demo,
    /\{ id: 4, code: "gold_25", name: "Gold \$25", displayOrder: 4, priceUsd: 25, capacity: 20,[^}]*prize: 375, treasury: 75, admin: 50 \}/,
  );
  assert.match(fallback, /id: tier\.id[\s\S]*tierCode: tier\.code[\s\S]*priceUsd: tier\.priceUsd[\s\S]*capacity: tier\.capacity/);
  assert.match(pool, /payoutVars\([\s\S]*selectedTier/);
  assert.match(payout, /minimumParticipants: formatNumber\(Number\(tier\?\.minimumParticipants \?\? 1\)/);
  assert.match(fa.pool.body, /حداقل \{minimumParticipants\} مشارکت‌کننده/);
  assert.match(
    fa.pool.body,
    /نتیجهٔ موقت پس از تکمیل ظرفیت، یا پس از بسته‌شدن دور/,
  );
  assert.equal(
    new Intl.NumberFormat("en-US", { style: "percent", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(1 / 20),
    "5.00%",
  );
  assert.match(pool, /minimumFractionDigits: 2/);
  assert.match(pool, /maximumFractionDigits: 2/);
});

test("pool detail scopes activity and ticket inspection to a validated active round", async () => {
  const pool = await read("../src/components/PoolBand.tsx");
  const detail = await read("../src/components/PoolDetail.tsx");

  assert.match(pool, /isRoundStateForTier\(roundCandidate, activeTierCode\)/);
  assert.match(pool, /tickets\.length !== sold/);
  assert.match(pool, /item\.roundId === round\.id/);
  assert.match(pool, /roundId: round\.id/);
  assert.match(pool, /commitmentHash/);
  assert.match(pool, /d\.ui\.statusDemo/);
  assert.doesNotMatch(detail, /PoolFact|formatCurrency/);
});

test("maintenance flag disables empty pool slots and accessible purchase controls", async () => {
  const pool = await read("../src/components/PoolBand.tsx");
  const grid = await read("../src/components/SignatureTicketGrid.tsx");
  const card = await read("../src/components/SignatureTicketCard.tsx");
  assert.match(pool, /const maintenance = Boolean\(state\?\.config\?\.maintenanceMode \?\? state\?\.config\?\.maintenance\)/);
  assert.match(pool, /const paused = maintenance;/);
  assert.match(card, /<button/);
  assert.doesNotMatch(card, /role="button"/);
  assert.match(pool, /role="progressbar"/);
  assert.match(pool, /aria-valuenow=\{sold\}/);
  assert.match(grid, /disabled=\{disabled && !ticket\}/);
  assert.match(grid, /disabled\s*\?\s*d\.ui\.statusMaintenance/);
  assert.match(pool, /disabled=\{busy \|\| remaining === 0 \|\| paused\}/);
  assert.doesNotMatch(pool, /window\.confirm\(/);
  assert.match(pool, /confirmPurchase/);
  assert.match(pool, /d\.pool\.confirmTitle/);
});

test("Silver and Bronze ownership percentages and purchase confirmation wording are accurate", async () => {
  const pool = await read("../src/components/PoolBand.tsx");
  const demoSession = await read("../src/lib/demoSession.ts");

  assert.equal(
    new Intl.NumberFormat("en-US", { style: "percent", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(1 / 40),
    "2.50%",
  );
  assert.equal(
    new Intl.NumberFormat("en-US", { style: "percent", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(1 / 30),
    "3.33%",
  );
  assert.match(pool, /minimumFractionDigits: 2/);
  assert.match(pool, /maximumFractionDigits: 2/);
  assert.match(fa.pool.cool, /هر بلیط تأییدشده یک ورودی جداگانه در این دور محسوب می‌شود/);
  assert.doesNotMatch(fa.pool.cool, /افزایش می‌دهد|سهم شما را افزایش/);
  assert.match(
    demoSession,
    /\{ id: 3, code: "silver_10", name: "Silver \$10", displayOrder: 3, priceUsd: 10, capacity: 30,[^}]*prize: 225, treasury: 45, admin: 30 \}/,
  );
  assert.match(pool, /setConfirmPurchase\(null\)/);
  assert.match(pool, /disabled=\{busy\}/);
  assert.match(
    fa.pool.boostBody,
    /انتخاب جایگاه‌ها.*درخواست خرید.*سرور.*پس از تأیید و ثبت موفق سرور.*مالکیت.*سریال.*اختصاص/,
  );
  assert.doesNotMatch(fa.pool.boostBody, /بلافاصله ثبت|سریال آن‌ها.*بلافاصله/);
  assert.match(
    fa.pool.confirmBody,
    /درخواست خرید.*سرور.*تا تأیید و ثبت نهایی.*بلیط‌ها.*خریداری‌شده.*مالکیت/,
  );
  assert.doesNotMatch(fa.pool.confirmBody, /بلیط‌ها بلافاصله ثبت/);
});

test("multi-ticket purchase controls sit immediately after the ticket grid", async () => {
  const pool = await read("../src/components/PoolBand.tsx");
  const gridComponent = await read("../src/components/SignatureTicketGrid.tsx");
  const ticketGrid = pool.indexOf("<SignatureTicketGrid");
  const purchaseControls = pool.indexOf('<div ref={buyControlsRef}', ticketGrid);
  const progress = pool.indexOf("{/* progress + urgency */}");

  assert.ok(ticketGrid >= 0 && ticketGrid < purchaseControls && purchaseControls < progress);
  assert.ok(
    gridComponent.indexOf('data-testid="signature-ticket-grid"') <
      gridComponent.indexOf("signature-ticket-summary") &&
      gridComponent.indexOf("signature-ticket-summary") < gridComponent.indexOf("{children}"),
  );
  assert.match(pool, /\(\[1, 3, 5\] as const\)\.map/);
  assert.match(pool, /onToggle=\{toggleSlot\}/);
  assert.match(pool, /purchaseSelected\(e\.currentTarget\)/);
  assert.match(pool, /d\.pool\.selectionNote/);
  assert.match(gridComponent, /ticketPrice \* selectedSlots\.length/);
  assert.doesNotMatch(pool, /void purchase\(1, e\.currentTarget\)/);
});

test("maintenance-off demo preview keeps seats and tier buttons interactive", async () => {
  const pool = await read("../src/components/PoolBand.tsx");
  const grid = await read("../src/components/SignatureTicketGrid.tsx");
  const tierCards = await read("../src/components/TierCards.tsx");
  const fallback = await read("../src/lib/previewFallback.ts");

  assert.match(fallback, /const maintenance = publicConfig\(\)\.maintenanceMode/);
  assert.doesNotMatch(pool, /isPreview && !isDemoSession/);
  assert.match(pool, /const paused = maintenance;/);
  assert.match(grid, /selected\s*\?\s*d\.pool\.selected\s*:\s*d\.pool\.open/);
  assert.match(pool, /disabled=\{busy \|\| remaining < c \|\| paused\}/);

  assert.doesNotMatch(tierCards, /isPreview \|\| Boolean\(state/);
  assert.match(tierCards, /const maintenance = Boolean\(state\?\.config\?\.maintenanceMode \?\? state\?\.config\?\.maintenance\)/);
  assert.match(tierCards, /disabled=\{maintenance\}/);
});

test("ticket grid themes cover existing tiers and use a safe future-tier fallback", () => {
  const tiers = [
    ["starter_1", "starter"],
    ["bronze_5", "bronze"],
    ["silver_10", "silver"],
    ["gold_25", "gold"],
    ["platinum_50", "platinum"],
    ["diamond_100", "diamond"],
    ["vip_whale_200", "vip"],
  ];
  for (const [tierCode, expectedTheme] of tiers) {
    assert.equal(ticketGridThemeForTier(tierCode).key, expectedTheme);
  }

  const themes = tiers.map(([tierCode]) => ticketGridThemeForTier(tierCode));
  assert.equal(new Set(themes.map((theme) => theme.accent)).size, 7);
  assert.equal(ticketGridThemeForTier("vip_whale_200").detail, "#f6d77e");
  assert.equal(ticketGridThemeForTier("platinum_50").accent, "#a7dcf8");
  assert.equal(ticketGridThemeForTier("emerald_future").key, "default");
  assert.equal(ticketGridThemeForTier("constructor").key, "default");
});

test("signature ticket grid exposes accessible states and honors reduced motion", async () => {
  const grid = await read("../src/components/SignatureTicketGrid.tsx");
  const card = await read("../src/components/SignatureTicketCard.tsx");
  const tierCards = await read("../src/components/TierCards.tsx");
  const styles = await read("../src/app/globals.css");

  for (const state of ["available", "selected", "sold", "disabled"]) {
    assert.ok(grid.includes(`"${state}"`), `${state} data state is missing`);
  }
  assert.match(card, /`signature-ticket-card--\$\{status\}`/);
  assert.match(card, /ticketGridThemeForTier\(tierCode \?\? ""\)/);
  assert.match(card, /"--ticket-accent": theme\.accent/);
  assert.match(grid, /Array\.from\(\{ length: capacity \}/);
  assert.match(grid, /grid-cols-3 gap-3 min-\[480px\]:grid-cols-4 md:grid-cols-5 xl:grid-cols-6/);
  assert.match(grid, /ariaPressed=\{ticket \? undefined : selected\}/);
  assert.match(card, /data-slot-state=\{dataSlotState\}/);
  assert.match(grid, /aria-live="polite"/);
  assert.match(grid, /role="group"/);
  assert.match(grid, /aria-label=\{d\.pool\.ticketGridLabel\}/);
  assert.match(grid, /d\.pool\.selectedNumbers/);
  assert.match(styles, /\.signature-ticket-card--sold::before,[\s\S]*display: none;/);
  assert.match(styles, /signature-ticket-led-orbit 7s linear infinite/);
  assert.match(styles, /tier-led-orbit 7s linear infinite/);
  assert.match(styles, /\.signature-ticket-card--pool\.signature-ticket-card--available::before \{\s*animation: signature-ticket-led-orbit 7s linear infinite;/);
  assert.match(tierCards, /ticketGridThemeForTier\(tier\.code\)/);
  assert.match(tierCards, /tier-led-card--selected/);
  assert.match(tierCards, /"--tier-accent": theme\.accent/);
  assert.match(styles, /\.tier-led-card:not\(\.tier-led-card--selected\):hover/);
  assert.match(styles, /\.signature-ticket-card--available:is\(:hover, :focus-visible\)::before/);
  assert.match(styles, /html\[data-perf="low"\][\s\S]*\.signature-ticket-card::before/);
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)[\s\S]*\.tier-led-card::before/);
});

test("the signature ticket presentation is reused for history, details, and real dashboard tickets", async () => {
  const details = await read("../src/components/TicketDetails.tsx");
  const history = await read("../src/components/MyTickets.tsx");
  const dashboard = await read("../src/components/DashboardOverview.tsx");
  const pool = await read("../src/components/PoolBand.tsx");

  assert.match(details, /<SignatureTicketCard/);
  assert.match(history, /<TicketSerialRow/);
  assert.match(dashboard, /const latestTicket = user\?\.tickets\[0\] \?\? null/);
  assert.match(dashboard, /<TicketSerialRow/);
  assert.doesNotMatch(pool, /ticket\.mine \? "pending" : "lost"/);
});

test("vault chart exposes localized reset and history controls", () => {
  for (const [label, dict] of Object.entries(locales)) {
    assert.ok(dict.vaultChart.reset, `${label}.vaultChart.reset is missing`);
    assert.ok(dict.vaultChart.history, `${label}.vaultChart.history is missing`);
    assert.ok(dict.vaultChart.candleLegend, `${label}.vaultChart.candleLegend is missing`);
    assert.ok(dict.vaultChart.bullish, `${label}.vaultChart.bullish is missing`);
    assert.ok(dict.vaultChart.bearish, `${label}.vaultChart.bearish is missing`);
  }
  assert.equal(fa.vaultChart.kickerDemo, "تحلیل خزانه · حالت دمو");
});

test("homepage hierarchy follows the pool narrative before secondary modules", async () => {
  const home = await read("../src/components/HomeOverview.tsx");
  const history = await read("../src/components/HistoryOverview.tsx");
  assert.match(home, /d\.homePage\.headline/);
  assert.match(home, /href=\{href\("\/pools"\)\}/);
  assert.match(home, /href=\{href\("\/wheel"\)\}/);
  assert.match(home, /item\.approvedAt && item\.settledAt/);
  assert.match(home, /item\.winningSerial !== "-"/);
  assert.match(home, /dataUnavailable \? null : state/);
  assert.match(home, /d\.homePage\.impactDisclaimer/);
  assert.match(home, /d\.homePage\.ledgerNote/);
  assert.match(home, /href=\{href\("\/treasury"\)\}/);
  assert.doesNotMatch(home, /<Faq|<Wallet|<TierCards|<WinnersHistory/);
  assert.match(history, /<WinnerSpotlight \/>/);
  assert.match(history, /<WinnersHistory \/>/);
});

test("form controls expose busy and pressed state", async () => {
  const deposit = await read("../src/components/DepositCard.tsx");
  const wallet = await read("../src/components/Wallet.tsx");
  const header = await read("../src/components/Header.tsx");
  assert.match(deposit, /aria-pressed=\{!custom && amount === a\}/);
  assert.match(deposit, /aria-busy=\{phase !== "" && phase !== "done"\}/);
  assert.match(wallet, /aria-busy=\{busy === "wd"\}/);
  assert.match(header, /aria-busy=\{busy\}/);
});

test("compound payout tokens stay intact and LTR-isolated in RTL copy", async () => {
  const payout = payoutShareTokens(37.5, 7.5, 5, 75, 15, 10);
  assert.equal(payout.winnerShare, "$37.50 (75%)");
  assert.equal(payout.treasuryShare, "$7.50 (15%)");
  assert.equal(payout.adminShare, "$5.00 (10%)");

  for (const [label, dict] of Object.entries(locales)) {
    assert.match(dict.hero.body, /\{winnerShare\}/, `${label}.hero.body`);
    assert.match(dict.hero.body, /\{treasuryShare\}/, `${label}.hero.body`);
    assert.match(dict.hero.body, /\{adminShare\}/, `${label}.hero.body`);
    assert.doesNotMatch(dict.hero.body, /\{winner\} \(\{prizePct\}\)/, `${label}.hero.body`);
    assert.match(dict.prizes.body, /\{winnerShare\}/, `${label}.prizes.body`);
    assert.match(dict.prizes.rtpNote, /\{winnerShare\}/, `${label}.prizes.rtpNote`);
    assert.match(dict.prizes.rtpNote, /\{treasuryShare\}/, `${label}.prizes.rtpNote`);
    assert.match(dict.prizes.rtpNote, /\{adminShare\}/, `${label}.prizes.rtpNote`);
    assert.match(dict.faq.items[2].a, /\{winnerShare\}/, `${label}.faq.items[2].a`);
    assert.match(dict.prizes.rows[4].how, /\{winnerShare\}/, `${label}.prizes.rows[4].how`);
    assert.ok(dict.prizes.treasuryShare, `${label}.prizes.treasuryShare is missing`);
    assert.ok(dict.prizes.adminShare, `${label}.prizes.adminShare is missing`);
  }

  const bidi = await read("../src/components/LtrText.tsx");
  assert.match(bidi, /<bdi dir="ltr"/);
  assert.match(bidi, /LTR_ISOLATE/);

  const hero = await read("../src/components/Hero.tsx");
  assert.match(hero, /<LtrTemplate template=\{d\.hero\.body\}/);
  assert.doesNotMatch(hero, /\{t\(d\.hero\.body, payout\)\}/);
  assert.doesNotMatch(hero, /dir="ltr"\s+className="micro inline-flex/);

  const sections = await read("../src/components/Sections.tsx");
  assert.match(sections, /<LtrTemplate template=\{d\.prizes\.body\}/);
  assert.match(sections, /<LtrTemplate template=\{d\.prizes\.rtpNote\}/);
  assert.match(sections, /<LtrTemplate template=\{r\.how\}/);
  assert.match(sections, /<LtrTemplate\s+template=\{f\.a\}/);
  assert.match(sections, /\{d\.footer\.about\}/);
  assert.doesNotMatch(sections, /\{t\(r\.how, payout\)\}/);

  const spotlight = await read("../src/components/WinnerSpotlight.tsx");
  assert.match(spotlight, /<LtrTemplate\s+template=\{d\.spotlight\.subtitle\}/);
  assert.doesNotMatch(spotlight, /dir="ltr"[^>]*>\s*\{d\.spotlight\.demoBadge\}/);
});

test("Persian round-split and treasury copy is unambiguous", () => {
  const copy = JSON.stringify(fa);
  assert.doesNotMatch(copy, /باشيد/);
  assert.doesNotMatch(copy, /میشود|میگیرد|قرعهکشی|شبیهسازی|بلیطهای/);
  assert.match(fa.phase2.wheel.consolationBody, /\$0\.05.*\$1\.00/);
  assert.doesNotMatch(fa.errors.demoLocalOnly, /^This action/);
  assert.match(fa.phase2.transparency.vaultNote, /ورودی.*ثبت‌شده خزانه/);
  assert.match(fa.phase2.transparency.vaultNote, /استخر یا جایزه هفتگی قطعی نیست/);
  assert.match(fa.phase2.transparency.vaultNote, /۷۵٪/);
  assert.match(fa.phase2.transparency.vaultNote, /۱۵٪/);
  assert.match(fa.phase2.transparency.vaultNote, /۱۰٪/);
  assert.doesNotMatch(fa.phase2.transparency.vaultNote, /پیش از تأیید سیستمی BETX نمایش داده/);
});
