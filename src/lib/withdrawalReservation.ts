import { and, eq, isNull } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { withdrawals } from "../db/schema.ts";

type Database = NodePgDatabase<Record<string, never>>;
type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

export async function reservePendingWithdrawalForBroadcast(
  tx: Tx,
  withdrawalId: number,
  txHash: string,
): Promise<boolean> {
  const claimed = await tx
    .update(withdrawals)
    .set({ status: "processing", txHash })
    .where(
      and(
        eq(withdrawals.id, withdrawalId),
        eq(withdrawals.status, "pending"),
        isNull(withdrawals.txHash),
      ),
    )
    .returning({ id: withdrawals.id });

  return claimed.length === 1;
}
