import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { withdrawals } from "@/db/schema";
import { requireAdminRole } from "@/lib/admin";
import { assertLegacyPermission } from "@/lib/phase2Policy";
import { claimWithdrawalForBroadcast, processWithdrawal, UserError } from "@/lib/store";
import {
  broadcast,
  buildSolanaUsdcPaymentTx,
  getSolanaSignedTransactionSignature,
  isSolanaBroadcastAuthorized,
  isValidSolanaAddress,
  isValidSolanaTxSignature,
  solanaExplorerTxUrl,
  verifySolanaTxStatus,
} from "@/lib/solana";
import { config, publicConfig } from "@/lib/config";
import { handleError } from "@/lib/api";
import { assertLiveDbMutationsAllowed } from "@/lib/mutationGuard";
import { sendMessage } from "@/lib/telegram";
import { botStrings } from "@/i18n/bot";
import { interpolate } from "@/i18n/config";
import { parseJson, adminWithdrawalPaySchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

/**
 * Pay a withdrawal from the operator's own Solana wallet.
 * No private key ever touches the server.
 *   { step: "build",  id, from }              -> unsigned USDC transfer to the player
 *   { step: "submit", id, signedTransaction } -> broadcast + mark paid with tx hash
 */
export async function POST(req: NextRequest) {
  const auth = requireAdminRole(req, ["ADMIN"]);
  if (!auth) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  if (!assertLegacyPermission(auth.role, "reconciliation:write")) {
    return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  }
  if (config.maintenanceMode) {
    return NextResponse.json({ ok: false, code: "maintenance", status: "MAINTENANCE", error: "maintenance" }, { status: 503 });
  }
  if (!publicConfig().paymentsEnabled) {
    return NextResponse.json({ ok: false, error: "paymentsDisabled" }, { status: 503 });
  }
  try {
    assertLiveDbMutationsAllowed();
    const body = parseJson(adminWithdrawalPaySchema, await req.json().catch(() => ({})));
    const w = (await db.select().from(withdrawals).where(eq(withdrawals.id, body.id)).limit(1))[0];
    if (!w) throw new UserError("wdNotFound", 404);

    if (body.step === "reconcile") {
      if (w.status !== "processing" || !w.txHash) throw new UserError("wdProcessed");
      const chainStatus = await verifySolanaTxStatus(w.txHash);
      if (chainStatus === "pending") {
        return NextResponse.json(
          { ok: true, status: "processing", pending: true, txid: w.txHash, explorer: solanaExplorerTxUrl(w.txHash) },
          { status: 202 },
        );
      }
      if (chainStatus === "failed") {
        throw new UserError("broadcastFailed", 400, { reason: "On-chain transaction failed" });
      }
      const { telegramId, locale } = await processWithdrawal(
        w.id,
        "paid",
        w.txHash,
        undefined,
        auth.actor,
      );
      if (telegramId) {
        await sendMessage(
          telegramId,
          interpolate(botStrings(locale).wdPaid, { amount: `$${Number(w.amount).toFixed(2)}` }) +
            `\n<a href="${solanaExplorerTxUrl(w.txHash)}">Solscan</a>`,
        );
      }
      return NextResponse.json({ ok: true, txid: w.txHash, explorer: solanaExplorerTxUrl(w.txHash) });
    }

    if (w.status !== "pending") throw new UserError("wdProcessed");

    if (body.step === "build") {
      if (!isValidSolanaAddress(body.from) || !isValidSolanaAddress(w.address)) throw new UserError("badAddress");
      const transaction = await buildSolanaUsdcPaymentTx({
        ownerAddress: body.from,
        destinationAddress: w.address,
        amountUsd: Number(w.amount),
      });
      const updated = await db
        .update(withdrawals)
        .set({ expectedTxId: transaction.blockhash })
        .where(and(eq(withdrawals.id, w.id), eq(withdrawals.status, "pending")))
        .returning({ id: withdrawals.id });
      if (!updated.length) throw new UserError("wdProcessed");
      return NextResponse.json({ ok: true, transaction });
    }

    if (body.step === "submit") {
      const signed = body.signedTransaction;
      if (!signed) throw new UserError("txMismatch");
      if (!isSolanaBroadcastAuthorized()) throw new UserError("gatewayOff", 503);
      const txid = getSolanaSignedTransactionSignature(signed);
      if (!txid || !isValidSolanaTxSignature(txid)) throw new UserError("txMismatch");
      if (!(await claimWithdrawalForBroadcast(w.id, txid, auth.actor))) {
        throw new UserError("wdProcessed");
      }

      const r = await broadcast(signed);
      if (!r.ok || !r.txid || !isValidSolanaTxSignature(r.txid) || r.txid !== txid) {
        throw new UserError("broadcastFailed", 400, { reason: r.error ?? "Invalid transaction signature" });
      }
      const { telegramId, locale } = await processWithdrawal(w.id, "paid", txid, undefined, auth.actor);
      if (telegramId) {
        await sendMessage(
          telegramId,
          interpolate(botStrings(locale).wdPaid, { amount: `$${Number(w.amount).toFixed(2)}` }) +
            `\n<a href="${solanaExplorerTxUrl(txid)}">Solscan</a>`,
        );
      }
      return NextResponse.json({ ok: true, txid, explorer: solanaExplorerTxUrl(txid) });
    }

    throw new UserError("txMismatch");
  } catch (e) {
    return handleError(e);
  }
}
