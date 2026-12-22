import Image from "next/image";
import { Chat } from "@/components/Chat";
import { Dashboard } from "@/components/Dashboard";
import { aggregate, dailyStats, days, findDrops, findGaps, periodSummary } from "@/lib/calculations";
import { getSeries, SOURCE } from "@/lib/data";
import { IDENTITY } from "@/lib/identity";

// Everything is computed on the server from the same functions the agent uses.
export default function Home() {
  const s = getSeries();
  const allDays = days(s);
  const data = {
    summary: periodSummary(s),
    daily: dailyStats(s),
    drops: findDrops(s),
    gaps: findGaps(s).filter((g) => !g.expected),
    days: allDays,
    hourly: aggregate(s, null, 60),
    byDay: Object.fromEntries(allDays.map((d) => [d, aggregate(s, d, 15)])),
  };
  return (
    <div className="min-h-dvh">
      <header className="bg-ink text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-6 py-4">
          <div className="flex items-center gap-3">
            {IDENTITY.image ? (
              <Image src={IDENTITY.image} alt={`${IDENTITY.name}, el asistente`} width={48} height={48} className="size-12 rounded-xl bg-white/10 object-contain p-0.5" priority />
            ) : (
              <span aria-hidden className="grid size-10 place-items-center rounded-xl bg-brand text-lg font-extrabold">{IDENTITY.name[0]}</span>
            )}
            <div>
              <h1 className="text-xl font-bold leading-tight">Disponibilidad de tiendas</h1>
              <p className="text-sm text-white/70">{SOURCE.name} · una muestra cada {SOURCE.stepSeconds} s · {SOURCE.timeZone}</p>
            </div>
          </div>
          <p className="rounded-full bg-white/10 px-3 py-1 text-sm">{data.summary.from} → {data.summary.to}</p>
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl gap-6 px-6 py-6 lg:grid-cols-[minmax(0,1fr)_400px]">
        <Dashboard data={data} />
        <aside className="lg:sticky lg:top-6 lg:self-start">
          <Chat
            examples={[
              "¿Qué pasó el 10 de febrero en la tarde?",
              "¿Qué días tuvieron caídas anormales?",
              "¿Las caídas de las 22:35 son normales?",
              "Avísame si vuelve a caer más del 20 %",
            ]}
          />
        </aside>
      </main>

      <footer className="mx-auto max-w-7xl px-6 pb-8 text-sm text-muted">
        Prototipo para la prueba técnica AI Interns. No es un producto oficial de Rappi. La métrica no incluye tienda, ciudad ni causa.
      </footer>
    </div>
  );
}
