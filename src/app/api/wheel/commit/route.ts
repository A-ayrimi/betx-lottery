import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/ratelimit";
import { createWheelSpinCommitment, UserError } from "@/lib/store";
import { assertRegion, handleError, unauthorized } from "@/lib/api";
import { assertLiveDbMutationsAllowed } from "@/lib/mutationGuard";
import { getSessionUser } from "@/lib/store";
import { config } from "@/lib/config";
import { assessSensitiveAction } from "@/lib/phase2Policy";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    assertLiveDbMutationsAllowed();
    const me = await getSessionUser();
    if (!me) return unauthorized("loginToSpin");
    const databaseTestMode =
      !config.live && process.env.NODE_ENV === "development" && process.env.BETX_TEST_DATABASE_UI === "true";
    if (!config.live && !databaseTestMode) {
      return NextResponse.json({ ok: false, status: "DEMO", error: "unavailable" }, { status: 503 });
    }
    if (config.maintenanceMode) {
      return NextResponse.json({ ok: false, code: "maintenance", status: "MAINTENANCE", error: "maintenance" }, { status: 503 });
    }
    await rateLimit("wheelCommit", me.id, 30);
    await assertRegion();
    const compliance = assessSensitiveAction(me, req.headers);
    if (!compliance.allowed) throw new UserError("region", 403, { country: compliance.reasons.join(",") });
    const commitment = await createWheelSpinCommitment(me.id);
    return NextResponse.json({ ok: true, ...commitment });
  } catch (e) {
    return handleError(e);
  }
}
