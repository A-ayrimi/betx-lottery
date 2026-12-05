import { NextRequest, NextResponse } from "next/server";
import { requireAdminRole } from "@/lib/admin";
import { handleError, maintenanceBlocked } from "@/lib/api";
import { assertLiveDbMutationsAllowed } from "@/lib/mutationGuard";
import { openAdminRound } from "@/lib/store";
import { assertLegacyPermission } from "@/lib/phase2Policy";
import { parseJson, adminRoundOpenSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = requireAdminRole(req, ["ADMIN"]);
  if (!auth) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  if (!assertLegacyPermission(auth.role, "rounds:draw")) {
    return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  }
  const blocked = maintenanceBlocked();
  if (blocked) return blocked;
  try {
    assertLiveDbMutationsAllowed();
    const body = parseJson(adminRoundOpenSchema, await req.json().catch(() => ({})));
    const tierSelector = body.tierId ?? body.tierCode;
    const round = await openAdminRound(auth.actor, tierSelector);
    return NextResponse.json({
      ok: true,
      round: { id: round.id, status: round.status, tierId: round.tierId },
    }, { status: 201 });
  } catch (error) {
    return handleError(error);
  }
}
