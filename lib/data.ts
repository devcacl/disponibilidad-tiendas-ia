// Single access point to the data. Today it is an in-memory sample; later, the case data.
export type Sale = { city: "Bogota" | "Medellin"; hour: number; orders: number };

// Shown on screen, so it stays in Spanish.
export const SOURCE = { name: "Datos de ejemplo", period: "un solo día", records: 4 };

export async function getSales(): Promise<Sale[]> {
  return [
    { city: "Bogota", hour: 12, orders: 340 },
    { city: "Bogota", hour: 13, orders: 210 },
    { city: "Medellin", hour: 12, orders: 180 },
    { city: "Medellin", hour: 13, orders: 95 },
  ];
}
