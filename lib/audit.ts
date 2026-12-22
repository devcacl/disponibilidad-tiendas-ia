// Optional Supabase log to audit answers and decisions.
// Without SUPABASE_URL and SUPABASE_SECRET_KEY it stores nothing and the app works the same.
export type AuditEvent = { type: "answer" | "decision"; trace_id: string; channel: string; data: Record<string, unknown> };

export async function recordEvent(event: AuditEvent): Promise<boolean> {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!url || !key) return false;
  try {
    const r = await fetch(`${url}/rest/v1/ai_events`, {
      method: "POST",
      headers: { apikey: key, "content-type": "application/json", prefer: "return=minimal" },
      body: JSON.stringify(event),
      signal: AbortSignal.timeout(8_000),
    });
    if (!r.ok) console.error(JSON.stringify({ event: "audit", status: r.status }));
    return r.ok;
  } catch (e) {
    console.error(JSON.stringify({ event: "audit", error: e instanceof Error ? e.name : "error" }));
    return false;
  }
}
