import type { AppState, DrawResult, UserState } from "./types.ts";
import type { VaultCandle } from "./vaultCandles.ts";
import { previewVaultCandles } from "./previewCandles.ts";
import { roundMoney } from "./tierAccounting.ts";
import { resolveTicketSlots } from "./ticketSlots.ts";
import { winnerAmountsForTier } from "./tierMath.ts";
import { WHEEL_SECTORS } from "./wheel.ts";
import { parseWheelMoneyToCents, resolveWheelPayout, wheelSurplusCents } from "./wheelFinance.ts";
import {
  bindWalletReferral,
  consumeSpin,
  creditReferralPurchase,
  loadWheelSpinLedger,
  saveWheelSpinLedger,
  spinQuotaFor,
  walletReferralCode,
} from "./wheelSpinRules.ts";

export const DEMO_WALLET_ADDRESS = "SOL_DEMO_WALLET_9999";
export const DEMO_REFERRED_WALLET_ADDRESS = "SOL_DEMO_REFERRED_WALLET_1111";
export const DEMO_TREASURY_ADDRESS = "SOL_DEMO_TREASURY_9999";
export const DEMO_SESSION_KEY = "betx_demo_session_v1";
export const DEMO_DRAW_PROOF_KEY = "betx_demo_draw_proof_v1";
export const DEMO_DRAW_SEED = "DEMO-ONLY-SEED-v1";
export const DEMO_STARTING_BALANCE = 10000;

export function demoVaultFloor(vault: AppState["vault"]): number {
  return roundMoney(Math.max(0, vault.vaultFloor ?? vault.initialCapital));
}

export function demoVaultAfterDraw(
  vault: AppState["vault"],
  treasuryContribution: number,
): AppState["vault"] {
  const nextFloor = roundMoney(demoVaultFloor(vault) + Math.max(0, treasuryContribution));
  return {
    ...vault,
    vaultFloor: nextFloor,
    balance: roundMoney(Math.max(vault.balance, nextFloor)),
  };
}

export type DemoDrawProof = {
  version: 1;
  roundId: number;
  seed: string;
  serials: string[];
  winningSerial: string;
  index: number;
  winnerName?: string;
  winnerWalletAddress?: string | null;
  winnerAccount?: string | null;
};

export function demoDrawIndex(roundId: number, serials: readonly string[]): number {
  if (serials.length === 0) return 0;
  let hash = 2166136261;
  const input = `${DEMO_DRAW_SEED}:${roundId}:${serials.join(",")}`;
  for (let index = 0; index < input.length; index++) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % serials.length;
}

export function saveDemoDrawProof(proof: DemoDrawProof) {
  window.localStorage.setItem(DEMO_DRAW_PROOF_KEY, JSON.stringify(proof));
}

export function loadDemoDrawProof(roundId: number): DemoDrawProof | null {
  const raw = window.localStorage.getItem(DEMO_DRAW_PROOF_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<DemoDrawProof>;
    if (
      parsed.version !== 1 ||
      parsed.roundId !== roundId ||
      typeof parsed.seed !== "string" ||
      !Array.isArray(parsed.serials) ||
      typeof parsed.winningSerial !== "string" ||
      typeof parsed.index !== "number"
    ) {
      window.localStorage.removeItem(DEMO_DRAW_PROOF_KEY);
      return null;
    }
    return parsed as DemoDrawProof;
  } catch {
    window.localStorage.removeItem(DEMO_DRAW_PROOF_KEY);
    return null;
  }
}

const DEMO_TIER_CONFIG = [
  { id: 1, code: "starter_1", name: "Starter $1", displayOrder: 1, priceUsd: 1, capacity: 50, prizePercentage: 75, treasuryPercentage: 15, adminPercentage: 10, prize: 37.5, treasury: 7.5, admin: 5 },
  { id: 2, code: "bronze_5", name: "Bronze $5", displayOrder: 2, priceUsd: 5, capacity: 40, prizePercentage: 75, treasuryPercentage: 15, adminPercentage: 10, prize: 150, treasury: 30, admin: 20 },
  { id: 3, code: "silver_10", name: "Silver $10", displayOrder: 3, priceUsd: 10, capacity: 30, prizePercentage: 75, treasuryPercentage: 15, adminPercentage: 10, prize: 225, treasury: 45, admin: 30 },
  { id: 4, code: "gold_25", name: "Gold $25", displayOrder: 4, priceUsd: 25, capacity: 20, prizePercentage: 75, treasuryPercentage: 15, adminPercentage: 10, prize: 375, treasury: 75, admin: 50 },
  { id: 5, code: "platinum_50", name: "Platinum $50", displayOrder: 5, priceUsd: 50, capacity: 20, prizePercentage: 80, treasuryPercentage: 12, adminPercentage: 8, prize: 800, treasury: 120, admin: 80 },
  { id: 6, code: "diamond_100", name: "Diamond $100", displayOrder: 6, priceUsd: 100, capacity: 15, prizePercentage: 80, treasuryPercentage: 12, adminPercentage: 8, prize: 1200, treasury: 180, admin: 120 },
  { id: 7, code: "vip_whale_200", name: "VIP Whale $200", displayOrder: 7, priceUsd: 200, capacity: 10, prizePercentage: 80, treasuryPercentage: 12, adminPercentage: 8, prize: 1600, treasury: 240, admin: 160 },
] as const;

const DEMO_STARTER_TIER = DEMO_TIER_CONFIG[0];

const DEMO_TIERS = DEMO_TIER_CONFIG.map((tier) => ({
  ...tier,
  status: "ACTIVE" as const,
  drawDurationMinutes: 4320,
  minimumParticipants: 1,
  maximumParticipants: tier.capacity,
  winnerAmounts: winnerAmountsForTier({ code: tier.code, prize: tier.prize }),
  rules: {},
}));

export const PREVIEW_TIER_SALES: Readonly<Record<string, number>> = {
  starter_1: 18,
  bronze_5: 12,
  silver_10: 9,
  gold_25: 6,
  platinum_50: 7,
  diamond_100: 5,
  vip_whale_200: 4,
};

const PREVIEW_BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function previewTicketSerial(roundId: number, index: number) {
  const randomPart = Array.from(
    { length: 12 },
    (_, position) => PREVIEW_BASE58[(roundId * 7 + index * 31 + position * 17) % PREVIEW_BASE58.length],
  ).join("");
  const checksum = PREVIEW_BASE58[(roundId + index) % PREVIEW_BASE58.length];
  return `BTX-R${roundId}-${randomPart}-${checksum}`;
}

export function previewTicketsForTier(tierCode: string, sold: number) {
  const tier = DEMO_TIER_CONFIG.find((item) => item.code === tierCode);
  const capacity = tier?.capacity ?? sold;
  const count = Math.max(0, Math.min(capacity, Math.floor(sold)));
  return Array.from({ length: count }, (_, index) => ({
    id: -(index + 1),
    serial: previewTicketSerial(tier?.id ?? 1, index + 1),
    slotNumber: index + 1,
    username: "Preview User",
    kind: "paid" as const,
    mine: false,
  }));
}

export function previewWinners(nowMs = Date.now()) {
  return [
    {
      roundId: 101,
      winnerName: "Preview Winner",
      winnerWalletAddress: "PREVIEW111111111111111111111111111111111",
      winnerAccount: "preview_winner",
      winningSerial: previewTicketSerial(101, 3),
      prize: 37.5,
      fee: 12.5,
      treasuryContribution: 7.5,
      adminGrossRevenue: 5,
      capacity: 50,
      sold: 50,
      drawnAt: new Date(nowMs - 2 * 3_600_000).toISOString(),
      approvedAt: null,
      settledAt: null,
      openedAt: new Date(nowMs - 3 * 3_600_000).toISOString(),
      seedHash: "PREVIEW-ONLY",
      serverSeed: null,
      feeStatus: "verified",
      feeTxHash: null,
    },
    {
      roundId: 100,
      winnerName: "Preview Player",
      winnerWalletAddress: "PREVIEW222222222222222222222222222222222",
      winnerAccount: "preview_player",
      winningSerial: previewTicketSerial(100, 7),
      prize: 150,
      fee: 30,
      treasuryContribution: 30,
      adminGrossRevenue: 20,
      capacity: 40,
      sold: 40,
      drawnAt: new Date(nowMs - 9 * 3_600_000).toISOString(),
      approvedAt: null,
      settledAt: null,
      openedAt: new Date(nowMs - 10 * 3_600_000).toISOString(),
      seedHash: "PREVIEW-ONLY",
      serverSeed: null,
      feeStatus: "verified",
      feeTxHash: null,
    },
    {
      roundId: 99,
      winnerName: "Preview Member",
      winnerWalletAddress: "PREVIEW333333333333333333333333333333333",
      winnerAccount: "preview_member",
      winningSerial: previewTicketSerial(99, 5),
      prize: 225,
      fee: 45,
      treasuryContribution: 45,
      adminGrossRevenue: 30,
      capacity: 30,
      sold: 30,
      drawnAt: new Date(nowMs - 26 * 3_600_000).toISOString(),
      approvedAt: null,
      settledAt: null,
      openedAt: new Date(nowMs - 27 * 3_600_000).toISOString(),
      seedHash: "PREVIEW-ONLY",
      serverSeed: null,
      feeStatus: "verified",
      feeTxHash: null,
    },
  ];
}

export function previewActivity(nowMs = Date.now()) {
  return [
    { id: -1, type: "ticket_buy" as const, user: "Preview User", amount: 25, at: new Date(nowMs - 4 * 60_000).toISOString() },
    { id: -2, type: "prize" as const, user: "Preview Winner", amount: 37.5, roundId: 101, at: new Date(nowMs - 2 * 3_600_000).toISOString() },
    { id: -3, type: "ticket_buy" as const, user: "Preview Player", amount: 10, at: new Date(nowMs - 5 * 3_600_000).toISOString() },
  ];
}

interface StoredDemoSession {
  version: 1;
  address: string;
  state: DemoAppState;
}

type DemoAppState = Omit<AppState, "5m"> & {
  round: NonNullable<AppState["round"]>;
  demoTierRounds: Record<string, NonNullable<AppState["round"]>>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function demoRoundForTier(tierCode: string, roundId: number, nowMs = Date.now()): NonNullable<AppState["round"]> {
  const tier = DEMO_TIER_CONFIG.find((item) => item.code === tierCode) ?? DEMO_STARTER_TIER;
  return {
    id: roundId,
    tierId: tier.id,
    tierCode: tier.code,
    closesAt: new Date(nowMs + 72 * 3600 * 1000).toISOString(),
    status: "OPEN",
    capacity: tier.capacity,
    priceUsd: tier.priceUsd,
    sold: 0,
    remaining: tier.capacity,
    prize: tier.prize,
    fee: tier.treasury,
    treasuryContribution: tier.treasury,
    adminGrossRevenue: tier.admin,
    seedHash: "DEMO-ONLY",
    tickets: [],
  };
}

function normalizeDemoTickets(
  tickets: NonNullable<AppState["round"]>["tickets"],
): NonNullable<AppState["round"]>["tickets"] {
  return tickets.map((ticket, index) => ({
    ...ticket,
    slotNumber: Number.isSafeInteger(ticket.slotNumber) ? ticket.slotNumber : index + 1,
  }));
}

function demoTierRoundsFromState(state: Record<string, unknown>, nowMs = Date.now()): Record<string, NonNullable<AppState["round"]>> {
  const raw = isRecord(state.demoTierRounds) ? state.demoTierRounds : null;
  const rounds: Record<string, NonNullable<AppState["round"]>> = {};
  for (const tier of DEMO_TIER_CONFIG) {
    const value = raw?.[tier.code];
    if (isRecord(value) && typeof value.id === "number" && typeof value.sold === "number" && Array.isArray(value.tickets)) {
      rounds[tier.code] = {
        ...demoRoundForTier(tier.code, value.id, nowMs),
        ...value,
        tierId: tier.id,
        tierCode: tier.code,
        capacity: tier.capacity,
        prize: tier.prize,
        fee: tier.treasury,
        treasuryContribution: tier.treasury,
        adminGrossRevenue: tier.admin,
        remaining: Math.max(0, tier.capacity - Number(value.sold)),
        tickets: normalizeDemoTickets(value.tickets as NonNullable<AppState["round"]>["tickets"]),
      } as NonNullable<AppState["round"]>;
      continue;
    }
    rounds[tier.code] = demoRoundForTier(tier.code, tier.id, nowMs);
  }
  const round = isRecord(state.round) ? state.round : null;
  const roundTier = typeof round?.tierCode === "string" ? round.tierCode : DEMO_STARTER_TIER.code;
  if (round && rounds[roundTier]) {
    const roundTickets = Array.isArray(round.tickets)
      ? normalizeDemoTickets(round.tickets as NonNullable<AppState["round"]>["tickets"])
      : rounds[roundTier].tickets;
    rounds[roundTier] = {
      ...rounds[roundTier],
      ...round,
      tickets: roundTickets,
      tierId: DEMO_TIER_CONFIG.find((tier) => tier.code === roundTier)?.id ?? DEMO_STARTER_TIER.id,
      tierCode: roundTier,
    } as NonNullable<AppState["round"]>;
  }
  return rounds;
}

function isDemoState(value: unknown): value is DemoAppState {
  if (!isRecord(value) || !isRecord(value.config) || !isRecord(value.round) || !isRecord(value.vault)) return false;
  const user = value.user;
  return (
    value.config.live === false &&
    isRecord(user) &&
    user.walletAddress === DEMO_WALLET_ADDRESS &&
    typeof user.balance === "number" &&
    Array.isArray(user.tickets) &&
    Array.isArray(value.round.tickets) &&
    Array.isArray(value.winners) &&
    Array.isArray(value.activity)
  );
}

export function isDemoAppState(state: AppState): state is DemoAppState {
  return state.config.live === false && state.round !== null && state.user?.walletAddress === DEMO_WALLET_ADDRESS;
}

export function isPreviewAppState(state: AppState | null | undefined): boolean {
  return Boolean(
    state &&
      !state.config.live &&
      state.round?.seedHash === "PREVIEW-ONLY",
  );
}

export function loadDemoSession(): StoredDemoSession | null {
  const raw = window.localStorage.getItem(DEMO_SESSION_KEY);
  if (!raw) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    window.localStorage.removeItem(DEMO_SESSION_KEY);
    return null;
  }
  if (
    !isRecord(parsed) ||
    parsed.version !== 1 ||
    parsed.address !== DEMO_WALLET_ADDRESS ||
    !isDemoState(parsed.state)
  ) {
    window.localStorage.removeItem(DEMO_SESSION_KEY);
    return null;
  }
  const rawState = parsed.state as Record<string, unknown>;
  const vault = parsed.state.vault as AppState["vault"];
  const floor = roundMoney(Math.max(0, vault.vaultFloor ?? vault.initialCapital));
  const demoTierRounds = demoTierRoundsFromState(rawState, Date.now());
  const activeTierCode =
    typeof (rawState.round as Record<string, unknown> | undefined)?.tierCode === "string"
      ? ((rawState.round as Record<string, unknown>).tierCode as string)
      : DEMO_STARTER_TIER.code;
  const normalized: DemoAppState = {
    ...parsed.state,
    demoTierRounds,
    round: demoTierRounds[activeTierCode] ?? demoTierRounds[DEMO_STARTER_TIER.code],
    vault: {
      ...vault,
      vaultFloor: floor,
      balance: roundMoney(Math.max(vault.balance, floor)),
      wheelCashBudget: roundMoney(Math.max(0, vault.wheelCashBudget ?? 0)),
    },
  };
  return { version: 1, address: DEMO_WALLET_ADDRESS, state: normalized };
}

export function saveDemoSession(state: DemoAppState) {
  if (!state.user || state.user.walletAddress !== DEMO_WALLET_ADDRESS) {
    throw new Error("Cannot persist a non-demo wallet session");
  }
  const session: StoredDemoSession = { version: 1, address: DEMO_WALLET_ADDRESS, state };
  window.localStorage.setItem(DEMO_SESSION_KEY, JSON.stringify(session));
}

export function clearDemoSession() {
  window.localStorage.removeItem(DEMO_SESSION_KEY);
}

function seedDemoReferralLedger(walletAddress: string) {
  const ledger = loadWheelSpinLedger();
  const seeded = bindWalletReferral(ledger, walletAddress, DEMO_REFERRED_WALLET_ADDRESS);
  const next = seeded.ok ? seeded.ledger : ledger;
  saveWheelSpinLedger(next);
  return next;
}

export function createDemoState(walletAddress: string | null = null, locale = "en", nowMs = Date.now()): DemoAppState {
  const now = new Date(nowMs).toISOString();
  if (walletAddress) seedDemoReferralLedger(walletAddress);
  const quota = spinQuotaFor(loadWheelSpinLedger(), walletAddress);
  const user: UserState | null = walletAddress
    ? {
        id: 0,
        username: "demo_tester",
        displayName: "Demo Tester",
        telegram: null,
        telegramLinked: false,
        walletAddress,
        referralCode: walletReferralCode(walletAddress),
        balance: DEMO_STARTING_BALANCE,
        totalDeposited: DEMO_STARTING_BALANCE,
        payoutAddress: walletAddress,
        bonusSpins: quota.referralUnlocks,
        tickets: [],
        locale,
        termsAccepted: true,
        selfExcludedUntil: null,
        depositLimit: null,
        pendingLimit: null,
        welcomeSpinUsed: quota.welcomeUsed,
        referralSpinUnlocks: quota.referralUnlocks,
        canSpin: quota.canSpin,
        nextSpinAt: null,
        deposits: [
          {
            id: -1,
            amount: DEMO_STARTING_BALANCE,
            status: "finished",
            credited: true,
            provider: "demo",
            invoiceUrl: null,
            createdAt: now,
          },
        ],
        withdrawals: [],
      }
    : null;

  const demoTierRounds = Object.fromEntries(
    DEMO_TIER_CONFIG.map((tier) => [tier.code, demoRoundForTier(tier.code, tier.id, nowMs)]),
  ) as Record<string, NonNullable<AppState["round"]>>;
  const activeTierCode = DEMO_STARTER_TIER.code;
  return {
    config: {
      company: "BETX",
      license: null,
      supportEmail: "support.betx@gmail.com",
      helpUrl: "https://www.begambleaware.org",
      live: false,
      maintenance: false,
      maintenanceMode: false,
      paymentsEnabled: false,
      botUsername: null,
      minDeposit: 1,
      minWithdraw: 5,
      referralDepositBonus: 0.5,
      adminWallet: DEMO_TREASURY_ADDRESS,
      solanaOnly: true,
      totalRoundRevenue: DEMO_STARTER_TIER.priceUsd * DEMO_STARTER_TIER.capacity,
      prizePerRound: DEMO_STARTER_TIER.prize,
      treasuryContributionPerRound: DEMO_STARTER_TIER.treasury,
      adminGrossRevenuePerRound: DEMO_STARTER_TIER.admin,
      roundCapacity: DEMO_STARTER_TIER.capacity,
      ticketPrice: DEMO_STARTER_TIER.priceUsd,
      solana: {
        enabled: false,
        network: "mainnet-beta",
        treasuryAddress: "5TekXvxKMMhhHea399Kyf28Paun9pY3QhAtUte4N8xdy",
        usdcMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
        decimals: 6,
        rpcUrl: "https://api.mainnet-beta.solana.com",
        explorer: "https://solscan.io",
      },
    },
    region: { country: null, blocked: false },
    tiers: DEMO_TIERS,
    demoTierRounds,
    vault: {
      balance: 20,
      vaultFloor: 20,
      wheelCashBudget: 0,
      initialCapital: 20,
      totalFees: 0,
      totalPaid: 0,
      treasuryPaid: 0,
      roundsCompleted: 0,
      ticketsSold: 0,
      adminWallet: DEMO_TREASURY_ADDRESS,
      adminEarnings: 0,
      adminPaid: 0,
      ledgerStatus: "verified",
      feePending: 0,
      feePendingCount: 0,
    },
    round: demoTierRounds[activeTierCode],
    winners: [],
    leaderboard: user
      ? [{ username: user.username, displayName: user.displayName, tickets: 0, won: 0 }]
      : [],
    stats: { players: user ? 1 : 0, ticketsLast24: 0 },
    activity: [],
    user,
  };
}

export function createPreviewState(locale = "en", nowMs = 0): DemoAppState & { candles: VaultCandle[] } {
  const effectiveNowMs = nowMs > 0 ? nowMs : Date.UTC(2026, 0, 1, 0, 0, 0);
  const base = createDemoState(null, locale, effectiveNowMs);
  const sold = PREVIEW_TIER_SALES.starter_1 ?? 0;
  const vaultBalance = base.vault.balance;
  const initialCapital = base.vault.initialCapital;
  const vaultFloor = roundMoney(Math.max(initialCapital, base.vault.vaultFloor));
  const candles = previewVaultCandles("5m", effectiveNowMs, { current: vaultBalance, initial: initialCapital, floor: vaultFloor });
  const settledWinners = previewWinners(effectiveNowMs);
  const settledTreasury = settledWinners.reduce((sum, winner) => sum + winner.treasuryContribution, 0);
  const settledAdmin = settledWinners.reduce((sum, winner) => sum + winner.adminGrossRevenue, 0);
  const settledPrizes = settledWinners.reduce((sum, winner) => sum + winner.prize, 0);
  const settledTickets = settledWinners.reduce((sum, winner) => sum + (winner.sold ?? winner.capacity), 0);
  const round = (value: number) => Math.round(value * 100) / 100;
  const demoTierRounds = Object.fromEntries(
    DEMO_TIER_CONFIG.map((tier) => {
      const tierSold = PREVIEW_TIER_SALES[tier.code] ?? 0;
      return [
        tier.code,
        {
          ...demoRoundForTier(tier.code, tier.id, effectiveNowMs),
          sold: tierSold,
          remaining: Math.max(0, tier.capacity - tierSold),
          seedHash: "PREVIEW-ONLY",
          tickets: previewTicketsForTier(tier.code, tierSold),
        },
      ];
    }),
  ) as Record<string, NonNullable<AppState["round"]>>;
  return {
    ...base,
    candles,
    demoTierRounds,
    config: {
      ...base.config,
      live: false,
      maintenance: false,
      maintenanceMode: false,
      paymentsEnabled: false,
    },
    vault: {
      ...base.vault,
      balance: round(Math.max(vaultBalance, vaultFloor)),
      vaultFloor,
      wheelCashBudget: round(Math.max(0, base.vault.wheelCashBudget)),
      initialCapital: round(initialCapital),
      totalFees: round(settledTreasury),
      totalPaid: round(settledPrizes),
      treasuryPaid: round(settledTreasury),
      roundsCompleted: settledWinners.length,
      ticketsSold: settledTickets,
      adminEarnings: round(settledAdmin),
      adminPaid: 0,
      ledgerStatus: "verified",
      feePending: 0,
      feePendingCount: 0,
    },
    round: demoTierRounds[base.round.tierCode] ?? base.round,
    stats: { players: 61, ticketsLast24: 184 },
    winners: previewWinners(effectiveNowMs),
    activity: previewActivity(effectiveNowMs),
  };
}

export function previewProgress(nowMs = 0) {
  const state = createPreviewState("en", nowMs);
  return state.tiers.map((tier) => {
    const capacity = tier.capacity;
    const sold = Math.max(0, Math.min(capacity, PREVIEW_TIER_SALES[tier.code] ?? 0));
    return {
      code: tier.code,
      tierNumber: tier.displayOrder,
      roundId: tier.id,
      sold,
      capacity,
      remaining: capacity - sold,
      seedHash: state.round.seedHash,
      closesAt: state.round.closesAt,
    };
  });
}

export const previewTierProgress = previewProgress;

function randomUnit() {
  return Math.random();
}

export function buyDemoTickets(
  state: DemoAppState,
  requested: number,
  tierCode?: string,
  requestedSlots?: readonly number[],
) {
  const user = state.user;
  const activeTierCode = tierCode && state.demoTierRounds[tierCode] ? tierCode : state.round.tierCode;
  const round = state.demoTierRounds[activeTierCode] ?? state.round;
  const tier = DEMO_TIER_CONFIG.find((item) => item.code === activeTierCode) ?? DEMO_STARTER_TIER;
  if (!user) return { state, serials: [], roundId: round.id, transactionReference: null, draw: null, error: "login" as const };
  if (user.selfExcludedUntil && new Date(user.selfExcludedUntil).getTime() > Date.now()) {
    return { state, serials: [], roundId: round.id, transactionReference: null, draw: null, error: "excluded" as const };
  }

  const requestedCount = Math.min(10, Math.max(1, Math.floor(requested) || 1));
  const take = Math.min(requestedCount, round.remaining);
  if (take < 1) return { state, serials: [], roundId: round.id, transactionReference: null, draw: null, error: "roundFull" as const };
  if (requestedSlots && (requestedSlots.length !== requestedCount || take !== requestedCount)) {
    return { state, serials: [], roundId: round.id, transactionReference: null, draw: null, error: "slotUnavailable" as const };
  }
  const assignedSlots = resolveTicketSlots(
    round.capacity,
    round.tickets.map((ticket) => ticket.slotNumber),
    take,
    requestedSlots,
  );
  if (!assignedSlots) {
    return { state, serials: [], roundId: round.id, transactionReference: null, draw: null, error: "slotUnavailable" as const };
  }
  const cost = take * tier.priceUsd;
  if (user.balance < cost) return { state, serials: [], roundId: round.id, transactionReference: null, draw: null, error: "insufficient" as const };

  const createdAt = new Date().toISOString();
  const tickets = assignedSlots.map((slotNumber, index) => {
    const serial = previewTicketSerial(round.id, state.vault.ticketsSold + index + 1);
    return {
      id: state.vault.ticketsSold + index + 1,
      roundId: round.id,
      serial,
      slotNumber,
      kind: "gold" as const,
      createdAt,
      walletAddress: user.walletAddress ?? null,
      transactionReference: `DEMO-${round.id}-${state.vault.ticketsSold + index + 1}`,
      ticketStatus: "active" as const,
      status: "pending" as const,
      prize: 0,
      winningSerial: null,
    };
  });
  const serials = tickets.map((ticket) => ticket.serial);
  const roundTickets = tickets.map((ticket) => ({
    id: ticket.id,
    serial: ticket.serial,
    slotNumber: ticket.slotNumber,
    username: user.username,
    kind: ticket.kind,
    mine: true,
  }));
  const sold = round.sold + take;
  let nextUser: UserState = {
    ...user,
    balance: user.balance - cost,
    tickets: [...tickets, ...user.tickets],
  };
  const credited = creditReferralPurchase(loadWheelSpinLedger(), DEMO_REFERRED_WALLET_ADDRESS);
  if (credited.ok) {
    saveWheelSpinLedger(credited.ledger);
    const unlocks = Math.max(0, nextUser.referralSpinUnlocks ?? nextUser.bonusSpins ?? 0) + 1;
    nextUser = {
      ...nextUser,
      bonusSpins: unlocks,
      referralSpinUnlocks: unlocks,
      canSpin: true,
    };
  }
  const purchaseActivity: AppState["activity"][number] = {
    id: state.vault.ticketsSold + take,
    type: "ticket_buy",
    user: user.username,
    amount: cost,
    roundId: round.id,
    ticketCount: take,
    at: createdAt,
  };
  const nextRound: NonNullable<AppState["round"]> = {
    ...round,
    sold,
    remaining: tier.capacity - sold,
    tickets: [...round.tickets, ...roundTickets],
  };
  let nextState: DemoAppState = {
    ...state,
    user: nextUser,
    leaderboard: [
      {
        username: user.username,
        displayName: user.displayName,
        tickets: nextUser.tickets.length,
        won: state.leaderboard.find((row) => row.username === user.username)?.won ?? 0,
      },
    ],
    round: nextRound,
    demoTierRounds: { ...state.demoTierRounds, [activeTierCode]: nextRound },
    vault: { ...state.vault, ticketsSold: state.vault.ticketsSold + take },
    stats: { ...state.stats, ticketsLast24: state.stats.ticketsLast24 + take },
    activity: [purchaseActivity, ...state.activity].slice(0, 20),
  };

  if (sold < tier.capacity) {
    return {
      state: nextState,
      serials,
      roundId: round.id,
      transactionReference: tickets[0]?.transactionReference ?? null,
      draw: null,
      error: null,
    };
  }

  const pool = nextRound.tickets;
  const poolSerials = pool.map((ticket) => ticket.serial);
  const index = demoDrawIndex(round.id, poolSerials);
  const winner = pool[index];
  const drawnAt = new Date().toISOString();
  const prize = round.prize;
  const fee = round.fee;
  const settledTier = tier;
  const treasuryContribution = roundMoney((settledTier.priceUsd * sold * settledTier.treasuryPercentage) / 100);
  const adminContribution = roundMoney((settledTier.priceUsd * sold * settledTier.adminPercentage) / 100);
  const winningTickets: UserState["tickets"] = nextUser.tickets.map((ticket) =>
    ticket.roundId === round.id
      ? {
          ...ticket,
          status: ticket.serial === winner.serial ? "winner" : "lost",
          prize: ticket.serial === winner.serial ? prize : 0,
          winningSerial: winner.serial,
        }
      : ticket,
  );
  const finalUser: UserState = { ...nextUser, balance: nextUser.balance + prize, tickets: winningTickets };
  const result: DrawResult = {
    winnerName: user.displayName || user.username,
    winningSerial: winner.serial,
    prize,
    fee,
    adminGrossRevenue: adminContribution,
    roundId: round.id,
    serverSeed: DEMO_DRAW_SEED,
    drawnAt,
    adminWallet: state.vault.adminWallet,
    winnerWalletAddress: DEMO_WALLET_ADDRESS,
    winnerAccount: user.username,
    serials: poolSerials,
    youWon: winner.mine,
    yourTickets: pool.filter((ticket: { mine?: boolean }) => ticket.mine).length,
    demo: true,
  };
  const history: AppState["winners"][number] = {
    roundId: round.id,
    winnerName: result.winnerName,
    winnerWalletAddress: result.winnerWalletAddress ?? null,
    winnerAccount: result.winnerAccount ?? result.winnerName,
    winningSerial: result.winningSerial,
    prize,
    fee,
    treasuryContribution,
    adminGrossRevenue: adminContribution,
    capacity: round.capacity,
    sold,
    drawnAt,
    approvedAt: null,
    settledAt: drawnAt,
    openedAt: createdAt,
    seedHash: DEMO_DRAW_SEED,
    serverSeed: DEMO_DRAW_SEED as string | null,
    feeStatus: "demo",
    feeTxHash: null,
  };
  if (typeof window !== "undefined") {
    saveDemoDrawProof({
      version: 1,
      roundId: round.id,
      seed: DEMO_DRAW_SEED,
      serials: poolSerials,
      winningSerial: winner.serial,
      index,
      winnerName: result.winnerName,
      winnerWalletAddress: result.winnerWalletAddress ?? null,
      winnerAccount: result.winnerAccount ?? null,
    });
  }
  const prizeActivity: AppState["activity"][number] = {
    id: state.vault.ticketsSold + take + 1,
    type: "prize",
    user: user.username,
    amount: prize,
    roundId: round.id,
    at: drawnAt,
  };

  const resetRound = demoRoundForTier(activeTierCode, round.id + 1, Date.now());
  nextState = {
    ...nextState,
    user: finalUser,
    leaderboard: [
      {
        username: user.username,
        displayName: user.displayName,
        tickets: finalUser.tickets.length,
        won: (state.leaderboard.find((row) => row.username === user.username)?.won ?? 0) + prize,
      },
    ],
    round: resetRound,
    demoTierRounds: { ...nextState.demoTierRounds, [activeTierCode]: resetRound },
    vault: {
      ...demoVaultAfterDraw(nextState.vault, treasuryContribution),
      wheelCashBudget: roundMoney((nextState.vault.wheelCashBudget ?? 0) + adminContribution),
      totalFees: roundMoney(nextState.vault.totalFees + treasuryContribution),
      totalPaid: roundMoney(nextState.vault.totalPaid + prize),
      roundsCompleted: nextState.vault.roundsCompleted + 1,
      adminEarnings: roundMoney(nextState.vault.adminEarnings + adminContribution),
    },
    winners: [history, ...nextState.winners].slice(0, 20),
    activity: [prizeActivity, ...nextState.activity].slice(0, 20),
  };
  return {
    state: nextState,
    serials,
    roundId: history.roundId,
    transactionReference: tickets[0]?.transactionReference ?? null,
    draw: result,
    error: null,
  };
}

function pickDemoSector() {
  const total = WHEEL_SECTORS.reduce((sum, sector) => sum + sector.weight, 0);
  let remaining = Math.floor(randomUnit() * total);
  for (let index = 0; index < WHEEL_SECTORS.length; index++) {
    remaining -= WHEEL_SECTORS[index].weight;
    if (remaining < 0) return index;
  }
  return 0;
}

export function spinDemoWheel(state: DemoAppState) {
  const user = state.user;
  if (!user) return { state, ok: false as const, error: "login" };
  if (user.selfExcludedUntil && new Date(user.selfExcludedUntil).getTime() > Date.now()) {
    return { state, ok: false as const, error: "excluded" };
  }
  const consumed = consumeSpin(loadWheelSpinLedger(), user.walletAddress);
  if (!consumed.ok) return { state, ok: false as const, error: "spinLocked" };
  saveWheelSpinLedger(consumed.ledger);
  const quota = spinQuotaFor(consumed.ledger, user.walletAddress);

  const index = pickDemoSector();
  const floorCents = parseWheelMoneyToCents(demoVaultFloor(state.vault));
  const budgetCents = parseWheelMoneyToCents(state.vault.wheelCashBudget ?? 0);
  const surplusCents = wheelSurplusCents(floorCents + budgetCents, floorCents);
  const payout = resolveWheelPayout(WHEEL_SECTORS[index].valueCents, surplusCents);
  const prize = payout.cashCents / 100;
  const createdAt = new Date();
  const spinActivity: AppState["activity"][number] = {
    id: Date.now(),
    type: "prize",
    user: user.username,
    amount: prize,
    at: createdAt.toISOString(),
  };
  const nextState: DemoAppState = {
    ...state,
    user: {
      ...user,
      balance: user.balance + prize,
      bonusSpins: Math.max(0, (user.bonusSpins ?? 0) - (consumed.kind === "referral" ? 1 : 0)) + payout.bonusSpins,
      welcomeSpinUsed: quota.welcomeUsed,
      referralSpinUnlocks: quota.referralUnlocks,
      canSpin: quota.canSpin,
      nextSpinAt: null,
    },
    vault: {
      ...state.vault,
      balance: Math.max(demoVaultFloor(state.vault), state.vault.balance),
      wheelCashBudget: roundMoney(Math.max(0, budgetCents / 100 - prize)),
      totalPaid: Number((state.vault.totalPaid + prize).toFixed(2)),
    },
    activity: prize > 0 ? [spinActivity, ...state.activity].slice(0, 20) : state.activity,
  };
  return { state: nextState, ok: true as const, index, prize, loyaltySpins: payout.bonusSpins };
}

export function depositDemoBalance(state: DemoAppState, amount: number) {
  const user = state.user;
  if (!user || !Number.isFinite(amount) || amount <= 0 || amount > 500) return null;
  if (user.selfExcludedUntil && new Date(user.selfExcludedUntil).getTime() > Date.now()) return null;
  if (user.depositLimit !== null && user.totalDeposited + amount > user.depositLimit) return null;
  const createdAt = new Date().toISOString();
  return {
    ...state,
    user: {
      ...user,
      balance: user.balance + amount,
      totalDeposited: user.totalDeposited + amount,
      deposits: [
        {
          id: -Date.now(),
          amount,
          status: "finished",
          credited: true,
          provider: "demo",
          invoiceUrl: null,
          createdAt,
        },
        ...user.deposits,
      ].slice(0, 20),
    },
  } satisfies DemoAppState;
}

export function withdrawDemoBalance(state: DemoAppState, amount: number, address: string) {
  const user = state.user;
  if (!user || !Number.isFinite(amount) || amount < state.config.minWithdraw || amount > user.balance || !address.trim()) {
    return null;
  }
  const createdAt = new Date().toISOString();
  return {
    ...state,
    user: {
      ...user,
      balance: user.balance - amount,
      withdrawals: [
        {
          id: -Date.now(),
          amount,
          address: address.trim(),
          status: "pending",
          txHash: null,
          createdAt,
        },
        ...user.withdrawals,
      ].slice(0, 20),
    },
  } satisfies DemoAppState;
}


