import { NextRequest, NextResponse } from "next/server";
import { limitByIp, rateLimit } from "@/lib/ratelimit";
import { verifyInitData, sendMessage } from "@/lib/telegram";
import { upsertTelegramUser } from "@/lib/tgUser";
import { setSession, UserError } from "@/lib/store";
import { assertRegion, handleError, maintenanceBlocked } from "@/lib/api";
import { assertLiveDbMutationsAllowed } from "@/lib/mutationGuard";
import { botStrings } from "@/i18n/bot";
import { interpolate } from "@/i18n/config";
import { parseJson, authTelegramSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

/** Telegram Mini App sign-in: the client posts window.Telegram.WebApp.initData */
export async function POST(req: NextRequest) {
  const blocked = maintenanceBlocked();
  if (blocked) return blocked;
  try {
    assertLiveDbMutationsAllowed();
    const country = await assertRegion();
    await limitByIp("tgauth", 20);
    const body = parseJson(authTelegramSchema, await req.json().catch(() => ({ initData: "" })));
    const verified = verifyInitData(body.initData);
    if (!verified) throw new UserError("badSignature", 401);
    const ref = verified.startParam?.startsWith("ref_") ? verified.startParam.slice(4) : null;
    const { user, created, inviter } = await upsertTelegramUser(verified.user, ref, country);
    if (inviter?.telegramId) {
      await sendMessage(
        inviter.telegramId,
        interpolate(botStrings(inviter.locale).inviteJoined, { name: user.displayName, count: "+1" }),
      );
    }
    await setSession(user.id);
    return NextResponse.json({ ok: true, created });
  } catch (e) {
    return handleError(e);
  }
}
