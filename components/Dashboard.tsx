"use client";
import { useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Bucket, DayStats, Drop, Gap, periodSummary } from "@/lib/calculations";
import type { QualityReport } from "@/lib/ingest";

type Data = {
  summary: ReturnType<typeof periodSummary>;
  daily: DayStats[];
  drops: Drop[];
  gaps: Gap[];
  quality: QualityReport;
  days: string[];
  hourly: Bucket[];
  byDay: Record<string, Bucket[]>;
};

const nf = new Intl.NumberFormat("es-CO");
const compact = new Intl.NumberFormat("es-CO", { notation: "compact", maximumFractionDigits: 1 });
const fmt = (n: number | null | undefined) => (n === null || n === undefined ? "Sin datos" : nf.format(n));
const dayLabel = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("es-CO", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

const askAssistant = (question: string) => window.dispatchEvent(new CustomEvent("assistant:ask", { detail: question }));

type KpiProps = { label: string; value: string; hint: string; question: string; active: boolean; onAsk: () => void };

// R8: a metric card is a button. It grows on hover, turns brand-colored when pressed and asks the assistant about it.
function Kpi({ label, value, hint, active, onAsk }: KpiProps) {
  return (
    <button
      type="button"
      onClick={onAsk}
      aria-pressed={active}
      className={`group rounded-xl border p-5 text-left shadow-[0_1px_2px_rgba(16,24,40,0.05)] transition duration-200 ease-out hover:-translate-y-0.5 hover:scale-[1.02] hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand active:scale-[0.99] ${active ? "border-brand bg-brand text-white shadow-lg" : "border-line bg-white hover:border-brand/60"}`}
    >
      <p className={`text-xs font-semibold uppercase tracking-wider ${active ? "text-white/85" : "text-muted"}`}>{label}</p>
      <p className={`mt-2 text-3xl font-semibold tabular-nums tracking-tight ${active ? "" : "group-hover:text-brand-dark"}`}>{value}</p>
      <p className={`mt-1 text-sm ${active ? "text-white/85" : "text-muted"}`}>{hint}</p>
      <p className={`mt-3 text-xs font-semibold ${active ? "text-white" : "text-brand-dark opacity-0 transition group-hover:opacity-100"}`}>{active ? "Respuesta en el chat" : "Preguntar a Rappid"}</p>
    </button>
  );
}

export function Dashboard({ data }: { data: Data }) {
  const [day, setDay] = useState<string | null>(null);
  const [showRecurring, setShowRecurring] = useState(false);
  const [activeKpi, setActiveKpi] = useState<string | null>(null);
  const { summary } = data;
  const worst = data.drops.filter((d) => d.kind === "abnormal").sort((a, b) => b.pct - a.pct)[0];

  // Null averages stay null so the chart shows a break instead of a fake line to zero.
  const chart = useMemo(
    () => (day ? data.byDay[day] : data.hourly).map((b) => ({ label: day ? b.start.slice(11) : b.start, value: b.avg })),
    [day, data],
  );
  const visibleDrops = data.drops.filter((d) => (!day || d.start.startsWith(day)) && (showRecurring || d.kind === "abnormal"));
  const marks = data.drops
    .filter((d) => d.kind === "abnormal" && (!day || d.start.startsWith(day)))
    .map((d) => ({ x1: day ? d.start.slice(11, 14) + (Number(d.start.slice(14, 16)) < 15 ? "00" : Number(d.start.slice(14, 16)) < 30 ? "15" : Number(d.start.slice(14, 16)) < 45 ? "30" : "45") : `${d.start.slice(0, 13)}:00`, id: d.start }));

  // Each card asks a question the tools can answer with data, in plain words.
  const kpis = [
    { label: "Pico del periodo", value: compact.format(summary.peak?.value ?? 0), hint: summary.peak ? `${dayLabel(summary.peak.day)} · ${summary.peak.time}` : "Sin datos", question: "Explícame el pico del periodo: cuándo fue, cuánto fue y cómo se compara con el pico de los otros días." },
    { label: "Pico diario promedio", value: summary.avgDailyPeak ? compact.format(summary.avgDailyPeak) : "Sin datos", hint: `Hora típica del pico: ${summary.typicalPeakHour ?? "sin datos"}`, question: "¿Cómo es un día típico de visibilidad? Dime a qué hora suele estar el pico y qué días quedaron por debajo del promedio." },
    { label: "Caídas anormales", value: String(summary.abnormalDrops), hint: `Más ${summary.recurringDrops} recurrentes (22:05 y 22:35)`, question: "Explícame las caídas anormales: cuáles fueron, cuál fue la más grave y si a esa misma hora los otros días también bajó. Si das una explicación, preséntala como hipótesis." },
    { label: "Cobertura de datos", value: `${summary.coveragePct}%`, hint: "Muestras presentes en horario de monitoreo", question: "¿Qué tan completos son los datos? Dime dónde faltan muestras y si eso afecta alguna conclusión." },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-6">
      {worst && (
        <section className="rounded-xl border-l-4 border-brand bg-ink p-6 text-white shadow-[0_1px_2px_rgba(16,24,40,0.05)]">
          <p className="text-xs font-semibold uppercase tracking-wider text-brand">Hallazgo principal</p>
          <p className="mt-1 text-xl font-bold">
            {dayLabel(worst.start.slice(0, 10))} a las {worst.start.slice(11)}: la visibilidad cayó {worst.pct}% en 5 minutos, en plena hora pico.
          </p>
          <p className="mt-1 text-white/75">
            Pasó de {fmt(worst.fromValue)} a {fmt(worst.lowestValue)}. Es la mayor de {summary.abnormalDrops} caídas anormales del periodo. Los datos no indican la causa.
          </p>
          <button
            type="button"
            onClick={() => askAssistant(`¿Lo que pasó el ${worst.start.slice(0, 10)} a las ${worst.start.slice(11)} es normal para esa hora? Compáralo con los otros días y dime qué tan grave fue.`)}
            className="mt-4 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-dark"
          >
            Analizar con Rappid
          </button>
        </section>
      )}

      <div className="grid gap-5 lg:grid-cols-[300px_minmax(0,1fr)]">
      <section aria-label="Métricas clave" className="grid content-start gap-3 sm:grid-cols-2 lg:grid-cols-1">
        {kpis.map((k) => (
          <Kpi key={k.label} {...k} active={activeKpi === k.label} onAsk={() => { setActiveKpi(k.label); askAssistant(k.question); }} />
        ))}
      </section>

      <section className="rounded-xl border border-line bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.05)] flex min-w-0 flex-col">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Tiendas visibles {day ? `· ${dayLabel(day)}` : "· todo el periodo"}</h2>
            <p className="text-sm text-muted">Promedio por {day ? "15 minutos" : "hora"}. Los cortes son horas sin datos (el monitoreo se apaga de noche). En coral, caídas anormales.</p>
          </div>
          <label className="flex items-center gap-2 text-sm">
            Día
            <select value={day ?? ""} onChange={(e) => setDay(e.target.value || null)} className="rounded-lg border border-line bg-white px-3 py-2">
              <option value="">Todo el periodo</option>
              {data.days.map((d) => <option key={d} value={d}>{dayLabel(d)}</option>)}
            </select>
          </label>
        </div>
        <div className="mt-4 h-72 flex-1 sm:h-80 lg:h-auto lg:min-h-[420px]">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chart} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="#ececf1" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 12 }} minTickGap={40} tickFormatter={(v: string) => (day ? v : v.slice(5, 10).split("-").reverse().join("/") + " " + v.slice(11))} />
              <YAxis tick={{ fontSize: 12 }} tickFormatter={(v: number) => compact.format(v)} width={48} />
              <Tooltip formatter={(v) => [fmt(v as number | null), "Tiendas visibles"]} labelFormatter={(l) => String(l)} />
              {marks.map((m) => <ReferenceArea key={m.id} x1={m.x1} x2={m.x1} stroke="#ff441f" strokeOpacity={0.6} strokeWidth={6} />)}
              <Line type="monotone" dataKey="value" stroke="#1d1d2b" strokeWidth={2} dot={false} connectNulls={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>
      </div>

      <section className="rounded-xl border border-line bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.05)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold">Caídas detectadas</h2>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={showRecurring} onChange={(e) => setShowRecurring(e.target.checked)} /> Mostrar recurrentes
          </label>
        </div>
        <p className="text-sm text-muted">Regla: {summary.dropRule}. Recurrente = se repite a la misma hora en 3 o más días.</p>
        {visibleDrops.length === 0 ? (
          <p className="mt-3 text-muted">Sin caídas para este filtro.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm tabular-nums">
              <thead className="text-xs uppercase tracking-wider text-muted">
                <tr><th className="py-2">Inicio</th><th>Duración</th><th>Antes</th><th>Mínimo</th><th>Caída</th><th>Tipo</th><th><span className="sr-only">Acción</span></th></tr>
              </thead>
              <tbody>
                {visibleDrops.map((d) => (
                  <tr key={d.start} className="border-t border-line">
                    <td className="py-2">{dayLabel(d.start.slice(0, 10))} {d.start.slice(11)}</td>
                    <td>{d.minutes} min</td>
                    <td>{fmt(d.fromValue)}</td>
                    <td>{fmt(d.lowestValue)}</td>
                    <td className="font-semibold text-brand-dark">−{d.pct}%</td>
                    <td>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${d.kind === "abnormal" ? "bg-brand-soft text-brand-dark" : "bg-canvas text-muted"}`}>
                        {d.kind === "abnormal" ? "Anormal" : "Recurrente"}
                      </span>
                    </td>
                    <td className="text-right">
                      {d.kind === "abnormal" && (
                        <button onClick={() => askAssistant(`Avísame por Telegram si vuelve a haber una caída de ${Math.max(10, Math.floor(d.pct / 2))} % o más, como la del ${d.start}.`)} className="rounded-lg border border-brand px-2 py-1 text-xs font-semibold text-brand-dark hover:bg-brand-soft">
                          Avísame si se repite
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-line bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.05)]">
        <h2 className="text-base font-semibold">Resumen por día</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm tabular-nums">
            <thead className="text-xs uppercase tracking-wider text-muted">
              <tr><th className="py-2">Día</th><th>Pico</th><th>Hora pico</th><th>Caídas anormales</th><th>Cobertura</th><th>Sin datos (inesperado)</th></tr>
            </thead>
            <tbody>
              {data.daily.map((d) => (
                <tr key={d.day} onClick={() => setDay(d.day)} className={`cursor-pointer border-t border-line hover:bg-canvas ${day === d.day ? "bg-brand-soft" : ""}`}>
                  <td className="py-2">{dayLabel(d.day)}{d.complete ? "" : " (parcial)"}</td>
                  <td>{fmt(d.peak)}</td>
                  <td>{d.peakTime ?? "Sin datos"}</td>
                  <td className={d.drops ? "font-semibold text-brand-dark" : ""}>{d.drops}</td>
                  <td>{d.coveragePct}%</td>
                  <td>{d.unexpectedGapMinutes ? `${d.unexpectedGapMinutes} min` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-sm text-muted">Toca un día para verlo en el gráfico. Huecos inesperados (en horario de monitoreo): {data.gaps.map((g) => `${g.start} (${g.minutes} min)`).join(" · ") || "ninguno"}.</p>
      </section>
      <section className="rounded-xl border border-line bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.05)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold">Calidad de los datos</h2>
          <button type="button" onClick={() => askAssistant("¿Qué tan confiables son los datos? Explícame el reporte de calidad en palabras simples.")} className="rounded-full border border-brand px-3 py-1.5 text-sm font-semibold text-brand-dark transition hover:bg-brand-soft">
            Preguntar a Rappid
          </button>
        </div>
        <p className="text-sm text-muted">Lo que hizo el pipeline con los archivos antes de calcular nada.</p>
        <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
          {[
            ["Archivos CSV leídos", fmt(data.quality.filesRead), `${data.quality.filesIgnored} ignorado (carpeta del sistema)`],
            ["Celdas leídas", fmt(data.quality.cellsRead), `${fmt(data.quality.overlappingCells)} repetidas entre archivos, unidas`],
            ["Muestras únicas", fmt(data.quality.uniqueSamples), "Una cada 10 segundos"],
            ["Valores en conflicto", fmt(data.quality.conflicts), "Si hubiera uno, el pipeline se detiene"],
            ["Instantes sin muestra", fmt(data.quality.emptySlots), "Casi todos en la pausa nocturna; se muestran como “sin datos”, no como cero"],
            ["Ceros", fmt(data.quality.zeros), "Solo al encender (06:11) o apagar (00:06) el monitoreo"],
          ].map(([k, v, h]) => (
            <div key={k} className="rounded-xl bg-canvas p-3">
              <dt className="text-muted">{k}</dt>
              <dd className="text-xl font-bold">{v}</dd>
              <dd className="text-xs text-muted">{h}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
