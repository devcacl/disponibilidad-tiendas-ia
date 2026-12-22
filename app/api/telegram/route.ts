import { after } from "next/server";
import { handleTelegram, isNew, parseTelegram, safeEqual, telegramAllowed } from "@/lib/channels";

export const maxDuration = 120;

export async function POST(req: Request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  if (!secret || !safeEqual(req.headers.get("x-telegram-bot-api-secret-token") ?? "", secret)) return new Response(null, { status: 401 });
  const m = parseTelegram(await req.json().catch(() => null));
  if (m && telegramAllowed(m.chat) && isNew(m.id)) after(() => handleTelegram(m));
  return new Response("ok");
}
