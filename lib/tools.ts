// What the agent can do. Adding a capability means adding an entry here: it shows up in the chat and in MCP.
import { z } from "zod";
import type { Tool } from "./agent";
import { peakHour, totalOrders } from "./calculations";
import { getSales } from "./data";

const city = z.enum(["Bogota", "Medellin"]);

export const DATA_CONTEXT = "Orders by city and hour for a single day (sample data). Cities: Bogota and Medellin.";

export const tools: Record<string, Tool> = {
  total_orders: {
    kind: "read",
    description: "Total orders for one city, or for all cities if none is given.",
    input: z.object({ city: city.optional() }),
    run: async (a) => totalOrders(await getSales(), a.city),
  },
  peak_hour: {
    kind: "read",
    description: "Hour with the most orders in a city.",
    input: z.object({ city }),
    run: async (a) => peakHour(await getSales(), a.city),
  },
  propose_alert: {
    kind: "proposal",
    description: "Prepares an alert for when hourly orders drop below a threshold.",
    input: z.object({ city, threshold: z.number().int().positive() }),
    run: (a) => a,
  },
};
