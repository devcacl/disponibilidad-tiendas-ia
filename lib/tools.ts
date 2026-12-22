// What the agent can do. Adding a capability means adding an entry here: it shows up in the chat and in MCP.
// Every tool reads the same calculations as the dashboard.
import { z } from "zod";
import type { Tool } from "./agent";
import { aggregate, compareSameTime, dailyStats, DROP_RULE, findDrops, findGaps, periodSummary } from "./calculations";
import { getQuality, getSeries } from "./data";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("Local day, YYYY-MM-DD (Bogota time)");

export const DATA_CONTEXT = [
  "One metric from synthetic monitoring: synthetic_monitoring_visible_stores (shown as 'tiendas visibles'), one sample every 10 seconds.",
  "Period: 2026-02-01 06:11 to 2026-02-11 15:00, Bogota time (GMT-5). Monitoring is off every night from about 00:06 to 06:11: those hours have no data.",
  "The data has NO store id, city, country, online/offline status per store, or cause. The exact unit of the metric is not documented: do not claim it counts unique stores.",
  `A drop is a fall of at least ${DROP_RULE.minPct}% versus ${DROP_RULE.windowMin} minutes earlier between ${DROP_RULE.fromHour}:00 and ${DROP_RULE.toHour}:00. It is 'recurring' if it happens at about the same time on ${DROP_RULE.recurringDays}+ days, otherwise 'abnormal'.`,
].join(" ");

export const tools: Record<string, Tool> = {
  period_summary: {
    kind: "read",
    description: "Overview of the whole period: peak value and time, average daily peak, typical peak hour, number of abnormal and recurring drops, data coverage.",
    input: z.object({}),
    run: () => periodSummary(getSeries()),
  },
  daily_stats: {
    kind: "read",
    description: "One row per day: peak, peak time, coverage %, abnormal drops, recurring drops, minutes of unexpected gaps, and whether the day is complete.",
    input: z.object({}),
    run: () => dailyStats(getSeries()),
  },
  series: {
    kind: "read",
    description: "Visible stores over one day, averaged per bucket (15 or 60 minutes). Buckets without samples have avg null = no data, not zero.",
    input: z.object({ day, bucket_minutes: z.union([z.literal(15), z.literal(60)]).default(60) }),
    run: (a) => aggregate(getSeries(), a.day, a.bucket_minutes).map(({ start, avg, min, max }) => ({ start, avg, min, max })),
  },
  find_drops: {
    kind: "read",
    description: "Detected drops with start time, end time, value before, lowest value, % drop, duration and kind (abnormal or recurring). Optionally for one day or one kind.",
    input: z.object({ day: day.optional(), kind: z.enum(["abnormal", "recurring", "all"]).default("all") }),
    run: (a) => findDrops(getSeries()).filter((d) => (!a.day || d.start.startsWith(a.day)) && (a.kind === "all" || d.kind === a.kind)),
  },
  data_gaps: {
    kind: "read",
    description: "Periods without samples longer than one minute. 'expected' = the nightly monitoring pause.",
    input: z.object({ include_expected: z.boolean().default(false) }),
    run: (a) => findGaps(getSeries()).filter((g) => a.include_expected || !g.expected),
  },
  data_quality: {
    kind: "read",
    description: "Data quality report from the ingestion pipeline: files read and ignored, overlapping cells merged, conflicts, empty slots and zeros (zeros only appear when monitoring starts at ~06:11 or stops at ~00:06).",
    input: z.object({}),
    run: () => getQuality(),
  },
  compare_same_time: {
    kind: "read",
    description: "Compares visible stores at one local time on one day with the same time on every other day (5-minute window). Use it to tell an incident from a normal daily pattern. It shows what is unusual, not why.",
    input: z.object({ day, time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).describe("Local time HH:MM") }),
    run: (a) => compareSameTime(getSeries(), a.day, a.time),
  },
  propose_alert: {
    kind: "proposal",
    description: "Prepares an alert to notify the owner on Telegram when visible stores drop by at least threshold_pct in 5 minutes. A person must approve it.",
    input: z.object({ threshold_pct: z.number().min(1).max(90), reference_drop: z.string().max(40).optional() }),
    run: (a) => a,
  },
};
