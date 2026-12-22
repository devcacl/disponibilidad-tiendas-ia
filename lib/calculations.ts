// Every calculation lives here. The screen, the agent and the MCP server all use them.
import type { Sale } from "./data";

export function totalOrders(sales: Sale[], city?: Sale["city"]) {
  const rows = sales.filter((s) => !city || s.city === city);
  return {
    city: city ?? "all",
    records: rows.length,
    total: rows.length ? rows.reduce((sum, s) => sum + s.orders, 0) : null, // null = no data
  };
}

export function peakHour(sales: Sale[], city: Sale["city"]) {
  const rows = sales.filter((s) => s.city === city);
  return rows.length ? rows.reduce((a, b) => (b.orders > a.orders ? b : a)) : null;
}
