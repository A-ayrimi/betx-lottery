import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { ledger, rounds, vault } from "@/db/schema";
import {
  buildCandles,
  reconcileCandles,
  summarizeCandles,
  type VaultBalanceEvent,
  type VaultCandle,
  type VaultTf,
} from "./candleSeries.ts";

export { VAULT_TF } from "./candleSeries.ts";
export type {
  VaultCandle,
  VaultPayload,
  VaultSummary,
  VaultTf,
} from "./candleSeries.ts";

const MAX_ROWS = 6000;
const MAX_ROUND_CANDLES = 60;

const SETTLED_ROUND_ENTRY_SQL = sql`exists (
  select 1 from ${rounds}
  where ${rounds.id} = ${ledger.roundId}
    and ${rounds.status} in ('SETTLED', 'settled')
    and ${rounds.winnerId} is not null
    and ${rounds.winningSerial} is not null
    and ${rounds.approvedAt} is not null
    and ${rounds.settledAt} is not null
)`;

export async function getVaultCandles(tf: VaultTf) {
  const balanceRows = await db
    .select({
      amount: ledger.amount,
      createdAt: ledger.createdAt,
      roundId: ledger.roundId,
      id: ledger.id,
      type: ledger.type,
      settled: sql<boolean>`case when ${SETTLED_ROUND_ENTRY_SQL} then true else false end`,
    })
    .from(ledger)
    .where(and(
      eq(ledger.account, "vault_balance"),
      isNotNull(ledger.reference),
      isNotNull(ledger.transactionKey),
    ))
    .orderBy(desc(ledger.createdAt), desc(ledger.id))
    .limit(MAX_ROWS);
  const raw = balanceRows
    .filter((entry) => entry.type === "vault_seed" || (entry.type === "vault_treasury_contribution" && entry.settled))
    .reverse();
  const [totals] = await db
    .select({
      current: sql<string>`coalesce(sum(case when ${ledger.type} = 'vault_seed' or (${ledger.type} = 'vault_treasury_contribution' and ${SETTLED_ROUND_ENTRY_SQL}) then ${ledger.amount} else 0 end), 0)`,
      initialCapital: sql<string>`coalesce(sum(case when ${ledger.type} = 'vault_seed' then ${ledger.amount} else 0 end), 0)`,
    })
    .from(ledger)
    .where(and(
      eq(ledger.account, "vault_balance"),
      isNotNull(ledger.reference),
      isNotNull(ledger.transactionKey),
    ));
  const [vaultRow] = await db.select().from(vault).limit(1);
  const ledgerCurrent = Number(totals?.current ?? 0);
  const ledgerInitial = Number(totals?.initialCapital ?? 0);
  const floor = Math.max(ledgerCurrent, Number(vaultRow?.balance ?? ledgerCurrent));
  const current = floor;
  const initial = Math.min(ledgerInitial, floor);
  let running = 0;
  const events: VaultBalanceEvent[] = raw.map((entry) => {
    const delta = Number(entry.amount);
    running += delta;
    return {
      ts: new Date(entry.createdAt).getTime(),
      delta,
      balanceAfter: running,
      roundBoundary: entry.type === "vault_treasury_contribution" && entry.roundId !== null,
      kind: entry.type,
    };
  });
  const now = Date.now();

  if (events.length === 0) {
    const flat: VaultCandle = {
      t: now,
      o: current,
      h: current,
      l: current,
      c: current,
      volume: 0,
      fees: 0,
      n: 0,
      inflow: 0,
      outflow: 0,
    };
    return {
      ok: true as const,
      tf,
      candles: reconcileCandles([flat], current, initial, floor),
      summary: summarizeCandles([flat], current, initial, floor),
      updatedAt: new Date(now).toISOString(),
    };
  }

  const candles = buildCandles(events, tf, now, initial, MAX_ROUND_CANDLES, current, floor);
  const summary = summarizeCandles(candles, current, initial, floor);
  return { ok: true as const, tf, candles, summary, updatedAt: new Date(now).toISOString() };
}
