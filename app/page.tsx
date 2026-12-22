import { Chat } from "@/components/Chat";
import { peakHour, totalOrders } from "@/lib/calculations";
import { getSales, SOURCE } from "@/lib/data";

export default async function Home() {
  const sales = await getSales();
  const peak = peakHour(sales, "Bogota");
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col gap-6 bg-slate-50 p-6 text-slate-900">
      <header>
        <h1 className="text-3xl font-bold">Base del proyecto</h1>
        <p className="text-lg text-slate-600">{SOURCE.name} · {SOURCE.period} · {SOURCE.records} registros</p>
      </header>
      <dl className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5"><dt className="text-lg">Pedidos totales</dt><dd className="text-4xl font-bold">{totalOrders(sales).total ?? "Sin datos"}</dd></div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5"><dt className="text-lg">Hora pico en Bogotá</dt><dd className="text-4xl font-bold">{peak ? `${peak.hour}:00` : "Sin datos"}</dd></div>
      </dl>
      <Chat examples={["¿Cuántos pedidos hubo en Bogotá?", "¿Qué ciudad tuvo más pedidos?", "Avísame si Medellín baja de 100 pedidos"]} />
    </main>
  );
}
