import { NextRequest, NextResponse } from "next/server";
import { limitByIp, rateLimit } from "@/lib/ratelimit";
import { eq } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { db } from "@/db";
import { deposits } from "@/db/schema";
import { creditDeposit, getSessionUser, UserError } from "@/lib/store";
import {
  getSolanaConfig,
  isValidSolanaTxSignature,
  solanaExplorerTxUrl,
  verifySolanaUsdcDepositOnChain,
} from "@/lib/solana";
import { handleError, unauthorized } from "@/lib/api";
import { assertLiveDbMutationsAllowed } from "@/lib/mutationGuard";
import { config, publicConfig } from "@/lib/config";
import { assessSensitiveAction } from "@/lib/phase2Policy";
import { parseJson, walletClaimSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

/**
 * Manual deposit: the user sent USDC from their *connected* wallet to the
 * BETX address and pastes the TXID. Ownership is proven by the earlier wallet
 * signature, so only transfers FROM that wallet can be claimed — and each
 * TXID only once (unique index on deposits.tx_hash).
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
    await rateLimit("claim", me.id, 10);
    const compliance = assessSensitiveAction(me, req.headers);
    if (!compliance.allowed) throw new UserError("region", 403, { country: compliance.reasons.join(",") });
    if (!me.walletAddress) throw new UserError("walletRequired");
    const solana = getSolanaConfig();
    if (!solana.treasuryAddress) throw new UserError("gatewayOff", 503);

    const body = parseJson(walletClaimSchema, await req.json().catch(() => ({ txid: "" })));
    const txid = body.txid;
    if (!isValidSolanaTxSignature(txid)) throw new UserError("badTxid");

    const respondFromRecordedDeposit = async (depositId: number) => {
      let dep = (
        await db.select().from(deposits).where(eq(deposits.id, depositId)).limit(1)
      )[0];
      if (!dep || dep.userId !== me.id || dep.provider !== "solana" || dep.txHash !== txid) {
        throw new UserError("txUsed", 409);
      }

      if (
        !dep.credited &&
        ["confirmed", "credit_deferred", "credit_deferred_limit"].includes(dep.status)
      ) {
        try {
          await creditDeposit(dep.id, "finished");
        } catch (error) {
          if (!(error instanceof UserError && error.code === "depositLimit")) throw error;
        }
        dep = (
          await db.select().from(deposits).where(eq(deposits.id, depositId)).limit(1)
        )[0];
        if (!dep) throw new UserError("txUsed", 409);
      }

      return NextResponse.json({
        ok: true,
        depositId: dep.id,
        amount: Number(dep.amountUsd),
        credited: dep.credited,
        status: dep.status,
        txid,
        explorer: solanaExplorerTxUrl(txid),
      }, { status: dep.credited ? 200 : 202 });
    };

    const used = (await db.select().from(deposits).where(eq(deposits.txHash, txid)).limit(1))[0];
    if (used) {
      if (used.userId !== me.id || used.provider !== "solana") {
        throw new UserError("txUsed", 409);
      }
      return respondFromRecordedDeposit(used.id);
    }

    const check = await verifySolanaUsdcDepositOnChain({
      txHash: txid,
      expectedFromAddress: me.walletAddress,
      minAmountUsd: 1,
    });
    if (check.status === "pending") throw new UserError("txNotFound", 409);
    if (check.status === "failed") throw new UserError("txNotYours");
    const amount = check.amountUsd ?? 0;
    if (amount <= 0) throw new UserError("txNotYours");
    let depId: number;
    try {
    assertLiveDbMutationsAllowed();
      depId = (
        await db
          .insert(deposits)
          .values({
            userId: me.id,
            provider: "solana",
            orderId: `SOL-${me.id}-${Date.now()}-${randomBytes(3).toString("hex")}`,
            amountUsd: String(amount),
            payCurrency: "usdc",
            status: "confirmed",
            txHash: txid,
            fromAddress: me.walletAddress,
          })
          .returning()
      )[0].id;
    } catch {
      throw new UserError("txUsed", 409); // lost a race on the unique index
    }
    return respondFromRecordedDeposit(depId);
  } catch (e) {
    return handleError(e);
  }
}
