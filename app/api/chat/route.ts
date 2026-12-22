import { after } from "next/server";
import { z } from "zod";
import { afterAnswer, answer } from "@/lib/channels";

export const maxDuration = 120;

const body = z.object({
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(12_000) }))
    .min(1)
    .max(20),
  deep: z.boolean().default(false),
});

export async function POST(req: Request) {
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ ok: false, error: "Solicitud inválida." }, { status: 400 });
  const r = await answer(parsed.data.messages, parsed.data.deep);
  after(() => afterAnswer(r, "web"));
  return Response.json(r);
}
