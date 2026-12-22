// The person approves or rejects on screen. An approved escalation really notifies the owner.
import { z } from "zod";
import { notifyOwner } from "@/lib/alerts";
import { recordEvent } from "@/lib/audit";

const body = z.object({
  traceId: z.uuid(),
  decision: z.enum(["approved", "rejected"]),
  escalation: z.object({ reason: z.string().max(200), summary: z.string().max(600) }).nullable(),
  proposals: z.array(z.object({ tool: z.string().max(80), data: z.unknown() })).max(5),
});

// Basic per-instance brake, so nobody can flood the person in charge with notices.
let rateWindow = { start: 0, uses: 0 };

export async function POST(req: Request) {
  const text = await req.text();
  const parsed = text.length <= 10_000 ? body.safeParse(((): unknown => { try { return JSON.parse(text); } catch { return null; } })()) : null;
  if (!parsed?.success) return Response.json({ error: "Solicitud inválida." }, { status: 400 });
  if (Date.now() - rateWindow.start > 60_000) rateWindow = { start: Date.now(), uses: 0 };
  if (++rateWindow.uses > 10) return Response.json({ error: "Demasiadas solicitudes." }, { status: 429 });

  const { traceId, decision, escalation, proposals } = parsed.data;
  const alertRule = proposals.find((p) => p.tool === "propose_alert")?.data as { threshold_pct?: unknown; reference_drop?: unknown } | undefined;
  const approved = decision === "approved";
  const [saved, escalated, ruleSent] = await Promise.all([
    recordEvent({ type: "decision", trace_id: traceId, channel: "web", data: { decision, escalation, proposals } }),
    escalation && approved
      ? notifyOwner({ kind: "escalation", title: "Una persona pide ayuda", detail: `${escalation.reason}\n${escalation.summary}\nId ${traceId}` })
      : false,
    // Approving a rule only notifies the owner; there is no live feed to watch yet, and we say so.
    alertRule && approved
      ? notifyOwner({
          kind: "alert_rule",
          title: "Regla de alerta aprobada",
          detail: `Avisar si la visibilidad de tiendas cae ${Number(alertRule.threshold_pct)}% o más en 5 minutos.${alertRule.reference_drop ? ` Referencia: ${String(alertRule.reference_drop).slice(0, 40)}.` : ""} Se activará cuando haya datos en vivo.\nId ${traceId}`,
        })
      : false,
  ]);
  return Response.json({ saved, notified: Boolean(escalated || ruleSent) });
}
