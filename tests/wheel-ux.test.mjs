import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { en } from "../src/i18n/dictionaries/en.ts";
import { fa } from "../src/i18n/dictionaries/fa.ts";
import { ar } from "../src/i18n/dictionaries/ar.ts";
import { es } from "../src/i18n/dictionaries/es.ts";
import { ru } from "../src/i18n/dictionaries/ru.ts";
import { tr } from "../src/i18n/dictionaries/tr.ts";
import {
  WHEEL_TOTAL_WEIGHT,
  wheelProbabilitiesByPrize,
} from "../src/lib/wheel.ts";
import { resolveWheelPayout } from "../src/lib/wheelFinance.ts";
import { resolveWheelResultPresentation } from "../src/lib/wheelPresentation.ts";

const locales = [
  { code: "en", dict: en, unavailable: "currently available", account: "per account", positiveCash: "positive cash amount", server: "server", proof: "independently recomputed", practice: "illustrative" },
  { code: "fa", dict: fa, unavailable: "در دسترس نیست", account: "هر حساب", positiveCash: "مبلغ نقدی مثبت", server: "سرور", proof: "مستقلاً", practice: "نمایشی" },
  { code: "ar", dict: ar, unavailable: "لا تتوفر حالياً", account: "لكل حساب", positiveCash: "مبلغاً نقدياً موجباً", server: "خادم", proof: "بشكل مستقل", practice: "توضيحية" },
  { code: "es", dict: es, unavailable: "no ofrece", account: "por cuenta", positiveCash: "importe en efectivo positivo", server: "servidor", proof: "forma independiente", practice: "ilustrativos" },
  { code: "ru", dict: ru, unavailable: "недоступны", account: "на аккаунт", positiveCash: "положительную денежную сумму", server: "сервера", proof: "независимо", practice: "иллюстратив" },
  { code: "tr", dict: tr, unavailable: "sunulmuyor", account: "her hesap", positiveCash: "pozitif nakit tutarı", server: "sunucu", proof: "bağımsız", practice: "örnektir" },
];

const wheelSourcePromise = readFile(
  new URL("../src/components/Wheel.tsx", import.meta.url),
  "utf8",
);

test("wheel result presentation distinguishes cash, bonus spins, zero, and adjusted outcomes", () => {
  assert.deepEqual(
    resolveWheelResultPresentation({
      cashAmount: 0.25,
      bonusSpins: 0,
      adjustedForProfit: false,
    }),
    {
      kind: "cash",
      cashAmount: 0.25,
      bonusSpins: 0,
      adjustedForProfit: false,
    },
  );
  assert.deepEqual(
    resolveWheelResultPresentation({
      cashAmount: 0,
      bonusSpins: 1,
      adjustedForProfit: true,
    }),
    {
      kind: "bonus-spin",
      cashAmount: 0,
      bonusSpins: 1,
      adjustedForProfit: true,
    },
  );
  assert.deepEqual(
    resolveWheelResultPresentation({
      cashAmount: 0,
      bonusSpins: 0,
      adjustedForProfit: true,
    }),
    {
      kind: "zero",
      cashAmount: 0,
      bonusSpins: 0,
      adjustedForProfit: true,
    },
  );
  assert.equal(
    resolveWheelResultPresentation({
      cashAmount: Number.NaN,
      bonusSpins: 0,
      adjustedForProfit: false,
    }),
    null,
  );
});

test("all supported locales avoid consolation promises and use account eligibility wording", () => {
  for (const { code, dict, unavailable, account, positiveCash } of locales) {
    assert.ok(
      dict.phase2.wheel.consolationBody.includes(unavailable),
      `${code} must state consolation rewards are unavailable`,
    );
    assert.equal("loyalty" in dict.phase2.wheel, false, `${code} must not advertise loyalty fallback`);
    assert.ok(dict.hero.body.includes(account), `${code} hero must describe account eligibility`);
    assert.ok(dict.wheel.body.includes(account), `${code} wheel copy must describe account eligibility`);
    assert.ok(dict.prizes.rows[1].how.includes(account), `${code} payout copy must describe account eligibility`);
    assert.ok(dict.faq.items[0].a.includes(account), `${code} FAQ must describe account eligibility`);
    assert.ok(
      dict.prizes.rows[1].when.includes(positiveCash),
      `${code} payout copy must make cash credit conditional`,
    );
  }
});

test("practice, payout, result, and verification copy is explicit in every locale", () => {
  for (const { code, dict, server, proof, practice } of locales) {
    assert.ok(dict.wheel.guestNote.includes(practice), `${code} practice mode must be labeled illustrative`);
    assert.ok(dict.wheel.guestPractice.includes("{amount}"), `${code} practice result must label the displayed sector`);
    assert.ok(dict.wheel.guestNote.length > 0);
    assert.ok(dict.wheel.cashCredited.length > 0);
    assert.ok(dict.wheel.demoCashCredited.length > 0);
    assert.ok(dict.wheel.bonusSpinRecorded.includes("{n}"));
    assert.ok(dict.wheel.demoBonusSpinRecorded.includes("{n}"));
    assert.ok(dict.wheel.noCashCredited.length > 0);
    assert.ok(dict.wheel.noCashAwarded.length > 0);
    assert.ok(dict.wheel.adjustedOutcome.length > 0);
    assert.ok(dict.wheel.pendingCommitment.length > 0);
    assert.ok(dict.wheel.pendingResult.length > 0);
    assert.ok(dict.wheel.fairVerified.includes(server), `${code} status must identify server verification`);
    assert.ok(dict.wheel.fairBody.includes(proof), `${code} proof copy must distinguish public recomputation`);
    assert.ok(dict.wheel.fairUnavailable.length > 0);
  }
});

test("wheel UI reserves cash-success wording for cash results and preserves pending request identity", async () => {
  const wheelSource = await wheelSourcePromise;
  assert.match(wheelSource, /spinResult\.kind === "cash"/);
  assert.match(wheelSource, /d\.wheel\.cashCredited/);
  assert.match(wheelSource, /isDemoSession \? d\.wheel\.demoCashCredited : d\.wheel\.cashCredited/);
  assert.match(wheelSource, /spinResult\.kind === "bonus-spin"/);
  assert.match(wheelSource, /d\.wheel\.noCashCredited/);
  assert.match(wheelSource, /spinResult\.kind === "zero"/);
  assert.match(wheelSource, /d\.wheel\.noCashAwarded/);
  assert.match(wheelSource, /pendingStage === "commitment"/);
  assert.match(wheelSource, /pendingStage === "spin"/);
  assert.match(wheelSource, /role="status" aria-live="polite"/);
  assert.match(wheelSource, /isPreview \|\| isDemoSession \|\| !user/);
  assert.doesNotMatch(wheelSource, /independentVerification/);

  const failureBranch = wheelSource.match(/if \(!res\.ok\) \{([\s\S]*?)\n    \}/)?.[1];
  assert.ok(failureBranch, "spin failure branch must be present");
  assert.match(failureBranch, /setPendingStage\(null\)/);
  assert.match(failureBranch, /setSpinning\(false\)/);
  assert.doesNotMatch(failureBranch, /setSpinResult\(/);
  assert.equal((wheelSource.match(/spinKeyRef\.current = null/g) ?? []).length, 1);
  assert.ok(wheelSource.indexOf("const resultPresentation =") < wheelSource.indexOf("spinKeyRef.current = null;"));
});

test("presentation changes preserve live odds and payout behavior", () => {
  assert.equal(WHEEL_TOTAL_WEIGHT, 212);
  assert.deepEqual(
    wheelProbabilitiesByPrize().map(({ valueCents, numerator }) => [valueCents, numerator]),
    [
      [5, 81],
      [10, 72],
      [25, 43],
      [50, 14],
      [100, 2],
    ],
  );
  assert.deepEqual(resolveWheelPayout(25, 25), {
    kind: "cash",
    cashCents: 25,
    bonusSpins: 0,
  });
  assert.deepEqual(resolveWheelPayout(25, 24), {
    kind: "loyalty",
    cashCents: 0,
    bonusSpins: 1,
  });
});
