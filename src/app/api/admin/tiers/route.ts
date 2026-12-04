import { NextRequest, NextResponse } from "next/server";
import { requireAdminRole } from "@/lib/admin";
import { handleError } from "@/lib/api";
import { assertLiveDbMutationsAllowed } from "@/lib/mutationGuard";
import { assertLegacyPermission } from "@/lib/phase2Policy";
import { createTier, listAllTiers } from "@/lib/tierAdmin";
import { parseJson, adminTierInputSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = requireAdminRole(req, ["ADMIN", "VIEWER"]);
  if (!auth) {
    return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  }
  if (!assertLegacyPermission(auth.role, "tiers:read")) {
    return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  }
  try {
    assertLiveDbMutationsAllowed();
    return NextResponse.json({ ok: true, tiers: await listAllTiers() });
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(req: NextRequest) {
  const auth = requireAdminRole(req, ["ADMIN"]);
  if (!auth) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  if (!assertLegacyPermission(auth.role, "tiers:write")) {
    return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  }
  try {
    assertLiveDbMutationsAllowed();
    const body = parseJson(adminTierInputSchema, await req.json().catch(() => ({})));
    const tier = await createTier(body, auth.actor);
    return NextResponse.json({ ok: true, tier }, { status: 201 });
  } catch (error) {
    return handleError(error);
  }
}
