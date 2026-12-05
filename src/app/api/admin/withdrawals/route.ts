import { NextRequest, NextResponse } from "next/server";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { deposits, withdrawals } from "@/db/schema";
import { requireAdminRole } from "@/lib/admin";
import { balanceSources } from "@/lib/balanceStatus";
import { processWithdrawal, getState } from "@/lib/store";
import { handleError, maintenanceBlocked } from "@/lib/api";
import { assertLiveDbMutationsAllowed } from "@/lib/mutationGuard";
import { sendMessage } from "@/lib/telegram";
import { botStrings } from "@/i18n/bot";
import { interpolate } from "@/i18n/config";
import { assertLegacyPermission } from "@/lib/phase2Policy";
import { parseJson, adminWithdrawalRejectSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = requireAdminRole(req, ["ADMIN"]);
  if (!auth) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  if (!assertLegacyPermission(auth.role, "reports:read")) {
    return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  }
  const [list, deps, state] = await Promise.all([
    db.select().from(withdrawals).orderBy(desc(withdrawals.id)).limit(100),
    db.select().from(deposits).orderBy(desc(deposits.id)).limit(50),
    getState(),
  ]);
  return NextResponse.json({
    ok: true,
    balanceSources: balanceSources(true),
    vaultSource: balanceSources(true).internalLedger,
    withdrawals: list,
    deposits: deps,
    vault: state.vault,
  });
}

export async function POST(req: NextRequest) {
  const auth = requireAdminRole(req, ["ADMIN"]);
  if (!auth) return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  if (!assertLegacyPermission(auth.role, "reconciliation:write")) {
    return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
  }
  const blocked = maintenanceBlocked();
  if (blocked) return blocked;
  try {
    assertLiveDbMutationsAllowed();
    const body = parseJson(adminWithdrawalRejectSchema, await req.json().catch(() => ({})));
    const action = "rejected" as const;

    const { withdrawal, telegramId, locale } = await processWithdrawal(
      Number(body.id),
      action,
      body.txHash ? String(body.txHash).slice(0, 120) : undefined,
      body.note ? String(body.note).slice(0, 200) : undefined,
      auth.actor,
    );
    if (telegramId) {
      const b = botStrings(locale);
      await sendMessage(
        telegramId,
        interpolate(b.wdRejected, { id: withdrawal.id }),
      );
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
