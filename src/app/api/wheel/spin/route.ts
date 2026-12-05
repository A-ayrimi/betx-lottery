import { NextRequest, NextResponse } from "next/server";
import { limitByIp, rateLimit } from "@/lib/ratelimit";
import { getSessionUser, spinWheel, UserError } from "@/lib/store";
import { assertRegion, handleError, unauthorized } from "@/lib/api";
import { assertLiveDbMutationsAllowed } from "@/lib/mutationGuard";
import { WHEEL_SECTORS } from "@/lib/wheel";
import { isValidWheelIdempotencyKey } from "@/lib/wheelFinance";
import { config } from "@/lib/config";
import { assessSensitiveAction } from "@/lib/phase2Policy";
import { parseJson, wheelSpinSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    assertLiveDbMutationsAllowed();
    const me = await getSessionUser();
    if (!me) return unauthorized("loginToSpin");
    const body = parseJson(wheelSpinSchema, await req.json().catch(() => null));
    const rawKey = body.idempotencyKey;
    const idempotencyKey = typeof rawKey === "string" ? rawKey.trim() : rawKey;
    if (!isValidWheelIdempotencyKey(idempotencyKey)) {
      return NextResponse.json({ ok: false, error: "invalidSpinRequest" }, { status: 400 });
    }
    const fairness = {
      commitmentId: body.commitmentId,
      clientSeed: body.clientSeed,
    };
    const databaseTestMode =
      !config.live && process.env.NODE_ENV === "development" && process.env.BETX_TEST_DATABASE_UI === "true";
    if (!config.live && !databaseTestMode) {
      return NextResponse.json({ ok: false, status: "DEMO", error: "unavailable" }, { status: 503 });
    }
    if (config.maintenanceMode) {
      return NextResponse.json({ ok: false, code: "maintenance", status: "MAINTENANCE", error: "maintenance" }, { status: 503 });
    }
    await rateLimit("spin", me.id, 10);
    await assertRegion();
    const compliance = assessSensitiveAction(me, req.headers);
    if (!compliance.allowed) throw new UserError("region", 403, { country: compliance.reasons.join(",") });
    const result = await spinWheel(me.id, idempotencyKey, fairness);
    return NextResponse.json({
      ok: true,
      index: result.index,
      prize: result.prize,
      loyaltySpins: result.loyaltySpins,
      replayed: result.replayed,
      fairness: result.fairness,
      sector: WHEEL_SECTORS[result.index].label,
    });
  } catch (e) {
    return handleError(e);
  }
}
