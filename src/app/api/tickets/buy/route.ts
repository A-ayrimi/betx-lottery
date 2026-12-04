import { NextRequest, NextResponse } from "next/server";
import { limitByIp, rateLimit } from "@/lib/ratelimit";
import { buyTickets, getSessionUser, UserError } from "@/lib/store";
import { assertRegion, handleError, unauthorized } from "@/lib/api";
import { assertLiveDbMutationsAllowed } from "@/lib/mutationGuard";
import { config } from "@/lib/config";
import { assessSensitiveAction } from "@/lib/phase2Policy";
import { parseJson, ticketPurchaseSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    assertLiveDbMutationsAllowed();
    const me = await getSessionUser();
    if (!me) return unauthorized("loginToBuy");
    if (config.maintenanceMode) {
      return NextResponse.json({ ok: false, code: "maintenance", status: "MAINTENANCE", error: "maintenance" }, { status: 503 });
    }
    await rateLimit("buy", me.id, 30);
    await assertRegion();
    const compliance = assessSensitiveAction(me, req.headers);
    if (!compliance.allowed) throw new UserError("region", 403, { country: compliance.reasons.join(",") });
    const body = parseJson(ticketPurchaseSchema, await req.json().catch(() => ({})));
    const tierSelector = body.tierId ?? body.tierCode;
    const result = await buyTickets(me.id, Number(body.count) || 1, tierSelector, body.slots);

    return NextResponse.json({
      ok: true,
      serials: result.serials,
      roundId: result.roundId,
      tierCode: result.tierCode,
      transactionReference: result.transactionReference,
      draw: result.draw
        ? {
            winnerName: result.draw.winnerName,
            winningSerial: result.draw.winningSerial,
            prize: result.draw.prize,
            fee: result.draw.fee,
            adminGrossRevenue: result.draw.adminGrossRevenue,
            roundId: result.draw.roundId,
            seedHash: result.draw.seedHash,
            serverSeed: result.draw.serverSeed,
            drawnAt: result.draw.drawnAt,
            adminWallet: result.draw.adminWallet,
            winnerWalletAddress: result.draw.winnerWalletAddress,
            winnerAccount: result.draw.winnerAccount,
            serials: result.draw.serials,
            youWon: result.draw.youWon,
            yourTickets: result.draw.yourTickets,
          }
        : null,
    });
  } catch (e) {
    return handleError(e);
  }
}
