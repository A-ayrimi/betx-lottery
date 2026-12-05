import { buildReferralUrl } from "./referralUrl";

export type WheelSpinKind = "welcome" | "referral";

export interface WalletSpinQuota {
  welcomeUsed: boolean;
  referralUnlocks: number;
}

export interface WalletReferralBinding {
  inviterWallet: string;
  referredWallet: string;
  code: string;
}

export interface WheelSpinLedger {
  wallets: Record<string, WalletSpinQuota>;
  referrals: WalletReferralBinding[];
  creditedReferredWallets: string[];
}

export const WHEEL_SPIN_STATE_KEY = "betx_wheel_spin_state_v1";

export function normalizeWalletAddress(wallet: string | null | undefined) {
  const value = (wallet ?? "").trim();
  return value || null;
}

function fnv1a(value: string) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

export function walletReferralCode(wallet: string) {
  const normalized = normalizeWalletAddress(wallet) ?? "";
  const forward = fnv1a(normalized).toString(36).toUpperCase().padStart(6, "0");
  const reverse = fnv1a([...normalized].reverse().join("")).toString(36).toUpperCase().padStart(6, "0");
  return `BTX${forward.slice(-6)}${reverse.slice(-6)}`;
}

export function emptyWalletSpinQuota(): WalletSpinQuota {
  return { welcomeUsed: false, referralUnlocks: 0 };
}

export function emptyWheelSpinLedger(): WheelSpinLedger {
  return { wallets: {}, referrals: [], creditedReferredWallets: [] };
}

export function cloneWheelSpinLedger(ledger: WheelSpinLedger): WheelSpinLedger {
  return {
    wallets: Object.fromEntries(
      Object.entries(ledger.wallets ?? {}).map(([wallet, quota]) => [wallet, { ...quota }]),
    ),
    referrals: (ledger.referrals ?? []).map((binding) => ({ ...binding })),
    creditedReferredWallets: [...(ledger.creditedReferredWallets ?? [])],
  };
}

function withWallet(ledger: WheelSpinLedger, wallet: string) {
  const next = cloneWheelSpinLedger(ledger);
  if (!next.wallets[wallet]) next.wallets[wallet] = emptyWalletSpinQuota();
  return next;
}

export type BindReferralResult =
  | { ok: true; duplicate: boolean; code: string; ledger: WheelSpinLedger }
  | { ok: false; reason: "invalid-wallet" | "self-referral" | "already-referred" };

export function bindWalletReferral(
  ledger: WheelSpinLedger,
  inviterWallet: string | null | undefined,
  referredWallet: string | null | undefined,
): BindReferralResult {
  const inviter = normalizeWalletAddress(inviterWallet);
  const referred = normalizeWalletAddress(referredWallet);
  if (!inviter || !referred) return { ok: false, reason: "invalid-wallet" };
  if (inviter === referred) return { ok: false, reason: "self-referral" };

  const existing = (ledger.referrals ?? []).find((item) => item.referredWallet === referred);
  if (existing) {
    if (existing.inviterWallet === inviter) {
      return { ok: true, duplicate: true, code: existing.code, ledger: cloneWheelSpinLedger(ledger) };
    }
    return { ok: false, reason: "already-referred" };
  }

  const code = walletReferralCode(inviter);
  const next = withWallet(withWallet(ledger, inviter), referred);
  next.referrals.push({ inviterWallet: inviter, referredWallet: referred, code });
  return { ok: true, duplicate: false, code, ledger: next };
}

export type CreditReferralPurchaseResult =
  | { ok: true; inviterWallet: string; ledger: WheelSpinLedger }
  | { ok: false; reason: "invalid-wallet" | "no-referral" | "already-credited" };

export function creditReferralPurchase(
  ledger: WheelSpinLedger,
  referredWallet: string | null | undefined,
): CreditReferralPurchaseResult {
  const referred = normalizeWalletAddress(referredWallet);
  if (!referred) return { ok: false, reason: "invalid-wallet" };
  const binding = (ledger.referrals ?? []).find((item) => item.referredWallet === referred);
  if (!binding) return { ok: false, reason: "no-referral" };
  if ((ledger.creditedReferredWallets ?? []).includes(referred)) {
    return { ok: false, reason: "already-credited" };
  }

  const next = withWallet(ledger, binding.inviterWallet);
  const quota = next.wallets[binding.inviterWallet];
  next.wallets[binding.inviterWallet] = {
    ...quota,
    referralUnlocks: Math.max(0, quota.referralUnlocks) + 1,
  };
  next.creditedReferredWallets = [...next.creditedReferredWallets, referred];
  return { ok: true, inviterWallet: binding.inviterWallet, ledger: next };
}

export function spinKind(welcomeUsed: boolean, referralUnlocks: number): WheelSpinKind | null {
  if (!welcomeUsed) return "welcome";
  if (Math.max(0, referralUnlocks) > 0) return "referral";
  return null;
}

export function spinQuotaFor(ledger: WheelSpinLedger, wallet: string | null | undefined) {
  const normalized = normalizeWalletAddress(wallet);
  const quota = normalized ? ledger.wallets?.[normalized] ?? emptyWalletSpinQuota() : emptyWalletSpinQuota();
  const kind = spinKind(quota.welcomeUsed, quota.referralUnlocks);
  const referralUnlocks = Math.max(0, quota.referralUnlocks);
  return {
    welcomeUsed: Boolean(quota.welcomeUsed),
    referralUnlocks,
    remainingSpins: (quota.welcomeUsed ? 0 : 1) + referralUnlocks,
    canSpin: kind !== null,
    kind,
  };
}

export type ConsumeSpinResult =
  | { ok: true; kind: WheelSpinKind; ledger: WheelSpinLedger }
  | { ok: false; reason: "invalid-wallet" | "locked" };

export function consumeSpin(
  ledger: WheelSpinLedger,
  wallet: string | null | undefined,
): ConsumeSpinResult {
  const normalized = normalizeWalletAddress(wallet);
  if (!normalized) return { ok: false, reason: "invalid-wallet" };
  const quota = ledger.wallets?.[normalized] ?? emptyWalletSpinQuota();
  if (!quota.welcomeUsed) {
    const next = withWallet(ledger, normalized);
    next.wallets[normalized] = { ...next.wallets[normalized], welcomeUsed: true };
    return { ok: true, kind: "welcome", ledger: next };
  }
  if (quota.referralUnlocks > 0) {
    const next = withWallet(ledger, normalized);
    next.wallets[normalized] = {
      ...next.wallets[normalized],
      referralUnlocks: Math.max(0, quota.referralUnlocks) - 1,
    };
    return { ok: true, kind: "referral", ledger: next };
  }
  return { ok: false, reason: "locked" };
}

export function walletReferralUrl(code: string, origin: string, botUsername?: string | null, canonicalOrigin?: string | null) {
  return buildReferralUrl({ code, origin, botUsername, canonicalOrigin });
}

export function loadWheelSpinLedger(key = WHEEL_SPIN_STATE_KEY): WheelSpinLedger {
  if (typeof window === "undefined") return emptyWheelSpinLedger();
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return emptyWheelSpinLedger();
    const parsed = JSON.parse(raw) as Partial<WheelSpinLedger>;
    return {
      wallets: parsed.wallets && typeof parsed.wallets === "object" ? parsed.wallets : {},
      referrals: Array.isArray(parsed.referrals) ? parsed.referrals : [],
      creditedReferredWallets: Array.isArray(parsed.creditedReferredWallets)
        ? parsed.creditedReferredWallets
        : [],
    };
  } catch {
    return emptyWheelSpinLedger();
  }
}

export function saveWheelSpinLedger(ledger: WheelSpinLedger, key = WHEEL_SPIN_STATE_KEY) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(ledger));
  } catch {
    return;
  }
}
