/**
 * Single source of truth for public referral links.
 *
 * - `canonicalOrigin` is supplied by the server in production (APP_URL via config.appUrl).
 * - `origin` is the browser origin, used only for local development.
 * - Bot deep links keep the existing `?start=ref_CODE` format.
 */
export interface ReferralUrlInput {
  code: string | null | undefined;
  botUsername?: string | null;
  canonicalOrigin?: string | null;
  origin?: string | null;
}

export function buildReferralUrl({ code, botUsername, canonicalOrigin, origin }: ReferralUrlInput): string {
  const clean = typeof code === "string" ? code.trim().toUpperCase() : "";
  if (!clean) return "";

  const bot = typeof botUsername === "string" ? botUsername.trim().replace(/^@/, "") : "";
  if (bot) return `https://t.me/${bot}?start=ref_${clean}`;

  // Production: must use canonicalOrigin; never fall back to browser origin
  if (process.env.NODE_ENV === "production") {
    const validOrigin = typeof canonicalOrigin === "string" && canonicalOrigin && canonicalOrigin !== "example.invalid" && canonicalOrigin.startsWith("https://");
    if (!validOrigin) return ""; // Explicitly unavailable — do not construct a misleading URL
    return `${canonicalOrigin.replace(/\/+$/, "")}/?ref=${clean}`;
  }

  // Development: may use browser origin
  const base = (canonicalOrigin || origin || "").replace(/\/+$/, "");
  return `${base}/?ref=${clean}`;
}
