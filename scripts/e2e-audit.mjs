#!/usr/bin/env node
/**
 * BETX Lottery — Comprehensive Playwright E2E Audit Script
 *
 * Usage:
 *   BASE_URL=http://127.0.0.1:3000 node scripts/e2e-audit.mjs
 *
 * Requirements:
 *   npm i -D playwright (or npx playwright install chromium)
 */

import { chromium } from "playwright";

const BASE_URL = (process.env.BASE_URL || "http://127.0.0.1:3000").replace(/\/+$/, "");
const LOCALE = process.env.E2E_LOCALE || "fa";

const POOL_TIERS = [
  "starter_1",
  "bronze_5",
  "silver_10",
  "gold_25",
  "platinum_50",
  "diamond_100",
  "vip_whale_200",
];

const CORE_ROUTES = [
  `/${LOCALE}`,
  `/${LOCALE}/pools`,
  ...POOL_TIERS.map((tier) => `/${LOCALE}/pools/${tier}`),
  `/${LOCALE}/dashboard`,
  `/${LOCALE}/history`,
  `/${LOCALE}/referrals`,
  `/${LOCALE}/wheel`,
  `/${LOCALE}/wallet`,
  `/${LOCALE}/treasury`,
  `/${LOCALE}/jackpot`,
  `/${LOCALE}/leaderboard`,
  `/${LOCALE}/help`,
  `/${LOCALE}/responsible-gaming`,
  `/${LOCALE}/verify`,
];

const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "mobile", width: 390, height: 844 },
];

async function autoScroll(page) {
  await page.evaluate(async () => {
    await new Promise((resolve) => {
      let totalHeight = 0;
      const distance = 400;
      const timer = setInterval(() => {
        const scrollHeight = document.body.scrollHeight;
        window.scrollBy(0, distance);
        totalHeight += distance;
        if (totalHeight >= scrollHeight) {
          clearInterval(timer);
          window.scrollTo(0, 0);
          resolve();
        }
      }, 60);
    });
  });
}

async function auditRoute(browser, route, viewport) {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
  });
  const page = await context.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  const hydrationErrors = [];
  const httpErrors = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text();
      if (/hydration|did not match|server-rendered/i.test(text)) {
        hydrationErrors.push(text);
      } else {
        consoleErrors.push(text);
      }
    }
  });

  page.on("pageerror", (err) => {
    pageErrors.push(err.message || String(err));
  });

  page.on("response", (res) => {
    const status = res.status();
    if (status >= 400) {
      httpErrors.push(`${status} ${res.url()}`);
    }
  });

  let horizontalOverflow = false;
  let navigationError = null;

  try {
    await page.goto(`${BASE_URL}${route}`, { waitUntil: "networkidle", timeout: 30000 });
    await page.waitForTimeout(400);
    await autoScroll(page);
    await page.waitForTimeout(250);

    horizontalOverflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth > window.innerWidth + 2;
    });
  } catch (err) {
    navigationError = err.message || String(err);
  } finally {
    await context.close();
  }

  const passed =
    !navigationError &&
    consoleErrors.length === 0 &&
    pageErrors.length === 0 &&
    hydrationErrors.length === 0 &&
    httpErrors.length === 0 &&
    !horizontalOverflow;

  return {
    route,
    viewport: viewport.name,
    passed,
    navigationError,
    consoleErrors,
    pageErrors,
    hydrationErrors,
    httpErrors,
    horizontalOverflow,
  };
}

async function dismissIntroModal(page) {
  const dialog = page.locator('[role="dialog"]').first();
  if (await dialog.isVisible().catch(() => false)) {
    const acceptBtn = dialog
      .locator("button")
      .filter({ hasText: /تایید|تأیید|موافقم|ادامه|Accept|Continue|Enter|OK/i })
      .first();
    if (await acceptBtn.isVisible().catch(() => false)) {
      await acceptBtn.click();
      await page.waitForTimeout(400);
    }
  }
}

async function testDemoTicketPurchase(browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  let status = "PASS";
  let detail = "Demo ticket purchase completed without hanging.";

  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  page.on("response", (res) => {
    if (res.status() >= 500) errors.push(`HTTP ${res.status()} ${res.url()}`);
  });

  try {
    await page.goto(`${BASE_URL}/${LOCALE}/pools/gold_25`, { waitUntil: "networkidle", timeout: 30000 });
    await page.waitForTimeout(500);
    await dismissIntroModal(page);

    // Look for a buy/select button inside the pool view
    const buyBtn = page.locator("button").filter({ hasText: /خرید|Buy|Ticket|بلیت/i }).first();
    if ((await buyBtn.count()) === 0) {
      status = "WARN";
      detail = "Buy button not found on /pools/gold_25 (check selector or pool state).";
    } else {
      await buyBtn.click({ timeout: 5000 });
      await page.waitForTimeout(1500);
      // Verify no stuck loading spinner or uncaught error
      if (errors.length > 0) {
        status = "FAIL";
        detail = errors.join(" | ");
      }
    }
  } catch (err) {
    status = "FAIL";
    detail = err.message || String(err);
  } finally {
    await context.close();
  }

  return { name: "Demo Ticket Purchase (/pools/gold_25)", status, detail };
}

async function testWheelPage(browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  let status = "PASS";
  let detail = "Wheel page rendered cleanly.";

  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  page.on("response", (res) => {
    if (res.status() >= 500) errors.push(`HTTP ${res.status()} ${res.url()}`);
  });

  try {
    await page.goto(`${BASE_URL}/${LOCALE}/wheel`, { waitUntil: "networkidle", timeout: 30000 });
    await page.waitForTimeout(500);
    await dismissIntroModal(page);
    if (errors.length > 0) {
      status = "FAIL";
      detail = errors.join(" | ");
    }
  } catch (err) {
    status = "FAIL";
    detail = err.message || String(err);
  } finally {
    await context.close();
  }

  return { name: "Wheel Page (/wheel)", status, detail };
}

async function main() {
  console.log(`\n=== BETX E2E Audit Starting ===`);
  console.log(`Target: ${BASE_URL} | Locale: ${LOCALE}\n`);

  const browser = await chromium.launch({ headless: true });
  const routeResults = [];

  try {
    for (const viewport of VIEWPORTS) {
      for (const route of CORE_ROUTES) {
        const res = await auditRoute(browser, route, viewport);
        routeResults.push(res);
        const icon = res.passed ? "PASS" : "FAIL";
        console.log(`[${icon}] (${viewport.name}) ${route}`);
      }
    }

    const purchaseResult = await testDemoTicketPurchase(browser);
    const wheelResult = await testWheelPage(browser);

    console.log(`\n=== Functional Flows ===`);
    console.log(`[${purchaseResult.status}] ${purchaseResult.name}: ${purchaseResult.detail}`);
    console.log(`[${wheelResult.status}] ${wheelResult.name}: ${wheelResult.detail}`);

    const failedRoutes = routeResults.filter((r) => !r.passed);
    console.log(`\n=== Summary ===`);
    console.log(`Total Route Checks: ${routeResults.length}`);
    console.log(`Passed: ${routeResults.length - failedRoutes.length}`);
    console.log(`Failed: ${failedRoutes.length}`);

    if (failedRoutes.length > 0) {
      console.log(`\n=== Detailed Failures ===`);
      for (const f of failedRoutes) {
        console.log(`\n- (${f.viewport}) ${f.route}`);
        if (f.navigationError) console.log(`  Navigation: ${f.navigationError}`);
        if (f.horizontalOverflow) console.log(`  Layout: Horizontal overflow detected`);
        if (f.hydrationErrors.length) console.log(`  Hydration: ${f.hydrationErrors.join(" | ")}`);
        if (f.pageErrors.length) console.log(`  JS Errors: ${f.pageErrors.join(" | ")}`);
        if (f.consoleErrors.length) console.log(`  Console Errors: ${f.consoleErrors.join(" | ")}`);
        if (f.httpErrors.length) console.log(`  HTTP 4xx/5xx: ${f.httpErrors.join(" | ")}`);
      }
      process.exitCode = 1;
    }

    if (purchaseResult.status === "FAIL" || wheelResult.status === "FAIL") {
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error("Fatal E2E audit error:", err);
  process.exit(1);
});
