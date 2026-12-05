const usdToken = (value: number) => {
  const safe = Number(value);
  if (!Number.isFinite(safe)) return "$0.00";
  const abs = Math.abs(safe).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return Object.is(safe, -0) || safe < 0 ? `-$${abs}` : `$${abs}`;
};

const percentToken = (value: number) => `${Math.round(Number(value) || 0)}%`;

export function payoutShareTokens(
  prize: number,
  treasury: number,
  admin: number,
  prizePct: number,
  treasuryPct: number,
  adminPct: number,
) {
  const winnerPercent = percentToken(prizePct);
  const vaultPercent = percentToken(treasuryPct);
  const adminPercent = percentToken(adminPct);
  return {
    prizePct: winnerPercent,
    treasuryPct: vaultPercent,
    adminPct: adminPercent,
    winnerShare: `${usdToken(prize)} (${winnerPercent})`,
    treasuryShare: `${usdToken(treasury)} (${vaultPercent})`,
    adminShare: `${usdToken(admin)} (${adminPercent})`,
  };
}
