import { NextRequest, NextResponse } from "next/server";
import { verifyWheelProof } from "@/lib/wheelFairness";
import { WHEEL_SECTORS, WHEEL_TOTAL_WEIGHT } from "@/lib/wheel";
import { handleError } from "@/lib/api";
import { parseJson, wheelProofSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = parseJson(wheelProofSchema, await req.json().catch(() => null));
    const result = verifyWheelProof({
      serverSeed: body.serverSeed,
      clientSeed: body.clientSeed,
      nonce: body.nonce,
      profitCents: body.profitCents,
      commitment: body.commitment,
      digest: body.digest,
      index: body.index,
      prizeCents: body.prizeCents,
    });
    if (!result.ok || !("digest" in result)) {
      return NextResponse.json({ ok: false, valid: false, error: "proofMismatch" }, { status: 400 });
    }
    const sector = WHEEL_SECTORS[result.index];
    return NextResponse.json({
      ok: true,
      valid: true,
      commitment: result.commitment,
      digest: result.digest,
      index: result.index,
      prizeCents: result.prizeCents,
      rawIndex: result.rawIndex,
      adjustedForProfit: result.adjustedForProfit,
      sector: sector.label,
      sectorWeight: sector.weight,
      totalWeight: WHEEL_TOTAL_WEIGHT,
    });
  } catch (error) {
    return handleError(error);
  }
}
