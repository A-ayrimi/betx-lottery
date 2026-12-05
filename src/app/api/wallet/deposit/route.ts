import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/ratelimit";
import { and, eq, isNull } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { db } from "@/db";
import { deposits } from "@/db/schema";
import { config, publicConfig } from "@/lib/config";
import { assertCanPlay, creditDeposit, getSessionUser, UserError } from "@/lib/store";
import {
  RECOVERABLE_SOLANA_DEPOSIT_STATUSES,
  DepositReservationError,
  isValidDepositIdempotencyKey,
  reserveDeposit,
} from "@/lib/depositReservations";
import {
  broadcast,
  buildSolanaUsdcTransferTx,
  getSolanaConfig,
  getSolanaSignedTransactionSignature,
  isSolanaBroadcastAuthorized,
  isValidSolanaTxSignature,
  solanaExplorerTxUrl,
  verifySolanaUsdcDepositOnChain,
} from "@/lib/solana";
import { assertRegion, handleError, unauthorized } from "@/lib/api";
import { assertLiveDbMutationsAllowed } from "@/lib/mutationGuard";
import { assessSensitiveAction } from "@/lib/phase2Policy";
import {
  parseJson,
  walletDepositSchema,
  walletDepositStatusSchema,
} from "@/lib/validation";

export const dynamic = "force-dynamic";

async function settleSolanaDepositIfConfirmed(depositId: number): Promise<void> {
  const dep = (
    await db.select().from(deposits).where(eq(deposits.id, depositId)).limit(1)
  )[0];

  if (!dep || dep.provider !== "solana" || !dep.txHash || dep.credited) return;

  const check = await verifySolanaUsdcDepositOnChain({
    txHash: dep.txHash,
    expectedFromAddress: dep.fromAddress ?? "",
    minAmountUsd: Number(dep.amountUsd),
  });

  if (check.status === "pending") return;

  if (check.status === "failed") {
    if (["confirmed", "credit_deferred", "credit_deferred_limit"].includes(dep.status)) return;
    await db
      .update(deposits)
      .set({ status: "failed", updatedAt: new Date() })
      .where(eq(deposits.id, dep.id));
    return;
  }

  await db
    .update(deposits)
    .set({ status: "confirmed", updatedAt: new Date() })
    .where(and(eq(deposits.id, dep.id), eq(deposits.credited, false)));

  try {
    await creditDeposit(depositId, "finished");
  } catch (error) {
    if (error instanceof UserError && error.code === "depositLimit") return;
    throw error;
  }
}
/**
 * Direct USDC (SPL) deposit from the connected Solana wallet.
 *   POST { step: "build",  amount, idempotencyKey }       -> unsigned transaction
 *   POST { step: "submit", depositId, signedTransaction } -> broadcast, returns txid
 *   GET  ?id=                                             -> on-chain status (credits once confirmed)
 */
export async function POST(req: NextRequest) {
  try {
    assertLiveDbMutationsAllowed();
    const me = await getSessionUser();
    if (!me) return unauthorized("loginToDeposit");
    if (config.maintenanceMode) {
      return NextResponse.json({ ok: false, code: "maintenance", status: "MAINTENANCE", error: "maintenance" }, { status: 503 });
    }
    if (!publicConfig().paymentsEnabled) {
      return NextResponse.json({ ok: false, error: "paymentsDisabled" }, { status: 503 });
    }
    await rateLimit("wdeposit", me.id, 20);
    const compliance = assessSensitiveAction(me, req.headers);
    if (!compliance.allowed) throw new UserError("region", 403, { country: compliance.reasons.join(",") });
    if (!me.walletAddress) throw new UserError("walletRequired");

    const solCfg = getSolanaConfig();
    if (!solCfg.treasuryAddress) throw new UserError("gatewayOff", 503);

    const body = parseJson(walletDepositSchema, await req.json().catch(() => ({})));

    if (body.step === "build") {
      await assertRegion();
      assertCanPlay(me);
      if (!isValidDepositIdempotencyKey(body.idempotencyKey)) {
        throw new UserError("depositRequestKey", 400);
      }

      const amount = Math.round(Number(body.amount) * 100) / 100;
      const { minDeposit, maxDeposit } = config.limits;
      const effectiveMin = Math.max(minDeposit, solCfg.minDepositUsd);
      if (
        !Number.isFinite(amount) ||
        amount < effectiveMin ||
        amount > maxDeposit
      ) {
        throw new UserError("depositRange", 400, {
          min: `$${effectiveMin}`,
          max: `$${maxDeposit}`,
        });
      }

      const dep = await reserveDeposit(db, {
        userId: me.id,
        provider: "solana",
        amount,
        orderId: `SOL-${me.id}-${Date.now()}-${randomBytes(3).toString("hex")}`,
        idempotencyKey: body.idempotencyKey.toLowerCase(),
        fromAddress: me.walletAddress,
      });

      try {
    assertLiveDbMutationsAllowed();
        const built = await buildSolanaUsdcTransferTx({
          ownerAddress: me.walletAddress,
          amountUsd: amount,
        });
        await db
          .update(deposits)
          .set({
            expectedTxId: built.blockhash,
            updatedAt: new Date(),
          })
          .where(eq(deposits.id, dep.id));

        return NextResponse.json({
          ok: true,
          depositId: dep.id,
          treasuryAddress: solCfg.treasuryAddress,
          usdcMint: solCfg.usdcMint,
          transaction: built,
        });
      } catch (error) {
        try {
    assertLiveDbMutationsAllowed();
          await db
            .update(deposits)
            .set({ status: "failed", updatedAt: new Date() })
            .where(eq(deposits.id, dep.id));
        } catch (cleanupError) {
          console.error(
            "Could not release the failed Solana deposit reservation",
            cleanupError
          );
        }
        throw error;
      }
    }

    if (body.step === "submit") {
      const dep = (
        await db
          .select()
          .from(deposits)
          .where(eq(deposits.id, Number(body.depositId)))
          .limit(1)
      )[0];
      if (!dep || dep.userId !== me.id || dep.provider !== "solana") {
        throw new UserError("txMismatch");
      }
      if (dep.status !== "waiting") {
        return NextResponse.json({
          ok: true,
          txid: dep.txHash,
          status: dep.status,
          explorer: dep.txHash ? solanaExplorerTxUrl(dep.txHash) : null,
        });
      }

      const txid = getSolanaSignedTransactionSignature(body.signedTransaction);
      if (!txid || !isValidSolanaTxSignature(txid)) throw new UserError("txMismatch");
      if (!isSolanaBroadcastAuthorized()) throw new UserError("gatewayOff", 503);

      const claimed = await db
        .update(deposits)
        .set({
          txHash: txid,
          status: "confirming",
          updatedAt: new Date(),
        })
        .where(and(
          eq(deposits.id, dep.id),
          eq(deposits.status, "waiting"),
          isNull(deposits.txHash),
        ))
        .returning({ id: deposits.id });
      if (claimed.length === 0) {
        const current = (
          await db.select().from(deposits).where(eq(deposits.id, dep.id)).limit(1)
        )[0];
        if (!current) throw new UserError("txMismatch");
        return NextResponse.json({
          ok: true,
          txid: current.txHash,
          status: current.status,
          explorer: current.txHash ? solanaExplorerTxUrl(current.txHash) : null,
        });
      }

      let r: Awaited<ReturnType<typeof broadcast>>;
      try {
        r = await broadcast(body.signedTransaction);
      } catch (error) {
        console.error("Solana deposit broadcast outcome is uncertain; retaining its recovery record", {
          depositId: dep.id,
          txid,
          error,
        });
        return NextResponse.json({
          ok: true,
          txid,
          status: "confirming",
          broadcastPending: true,
          explorer: solanaExplorerTxUrl(txid),
        }, { status: 202 });
      }

      if (!r.ok || !r.txid || !isValidSolanaTxSignature(r.txid) || r.txid !== txid) {
        console.error("Solana deposit broadcast was not conclusively acknowledged; retaining its recovery record", {
          depositId: dep.id,
          txid,
          broadcastTxid: r.txid,
          error: r.error,
        });
        return NextResponse.json({
          ok: true,
          txid,
          status: "confirming",
          broadcastPending: true,
          explorer: solanaExplorerTxUrl(txid),
        }, { status: 202 });
      }

      return NextResponse.json({
        ok: true,
        txid,
        status: "confirming",
        explorer: solanaExplorerTxUrl(txid),
      });
    }

    throw new UserError("txMismatch");
  } catch (e) {
    if (e instanceof DepositReservationError) {
      if (e.code === "user_not_found") {
        return handleError(new UserError("userNotFound", 404));
      }
      if (e.code === "idempotency_conflict") {
        return handleError(new UserError("depositRequestKey", 409));
      }
      return handleError(
        new UserError("depositLimit", 403, {
          limit: `$${e.limit?.toFixed(2) ?? "0.00"}`,
        })
      );
    }
    return handleError(e);
  }
}

export async function GET(req: NextRequest) {
  try {
    assertLiveDbMutationsAllowed();
    const me = await getSessionUser();
    if (!me) return unauthorized();
    if (config.maintenanceMode) {
      return NextResponse.json({ ok: false, code: "maintenance", status: "MAINTENANCE", error: "maintenance" }, { status: 503 });
    }
    if (!publicConfig().paymentsEnabled) {
      return NextResponse.json({ ok: false, error: "paymentsDisabled" }, { status: 503 });
    }
    await rateLimit("wstatus", me.id, 40);
    const compliance = assessSensitiveAction(me, req.headers);
    if (!compliance.allowed) throw new UserError("region", 403, { country: compliance.reasons.join(",") });
    const { id } = parseJson(walletDepositStatusSchema, {
      id: req.nextUrl.searchParams.get("id"),
    });
    let dep = (
      await db.select().from(deposits).where(eq(deposits.id, id)).limit(1)
    )[0];
    if (!dep || dep.userId !== me.id) throw new UserError("txMismatch", 404);

    if (
      dep.provider === "solana" &&
      !dep.credited &&
      RECOVERABLE_SOLANA_DEPOSIT_STATUSES.some((status) => status === dep.status)
    ) {
      await settleSolanaDepositIfConfirmed(dep.id);
      dep = (
        await db.select().from(deposits).where(eq(deposits.id, id)).limit(1)
      )[0];
    }

    return NextResponse.json({
      ok: true,
      status: dep.status,
      credited: dep.credited,
      amount: Number(dep.amountUsd),
      txid: dep.txHash,
      explorer: dep.txHash ? solanaExplorerTxUrl(dep.txHash) : null,
    });
  } catch (e) {
    return handleError(e);
  }
}