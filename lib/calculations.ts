// Every calculation lives here. The dashboard, the agent and the MCP server all use these functions.
import type { Series } from "./ingest";

const TZ_OFFSET_MS = -5 * 3_600_000; // Bogota, no daylight saving
// Monitoring runs from ~06:12 to midnight; outside that window a missing sample is expected.
const MONITORED_FROM_MIN = 6 * 60 + 12;
// Assumptions from docs/spec.md (R4), kept configurable.
export const DROP_RULE = { minPct: 10, windowMin: 5, fromHour: 8, toHour: 23, recurringDays: 3, recurringToleranceMin: 10 };

export type Point = { t: number; v: number | null };

const local = (t: number) => new Date(t + TZ_OFFSET_MS);
export const localDay = (t: number) => local(t).toISOString().slice(0, 10);
export const localTime = (t: number) => local(t).toISOString().slice(11, 16);
const minuteOfDay = (t: number) => local(t).getUTCHours() * 60 + local(t).getUTCMinutes();
const dayStart = (day: string) => Date.parse(`${day}T00:00:00Z`) - TZ_OFFSET_MS;

export function points(s: Series, from?: number, to?: number): Point[] {
  const out: Point[] = [];
  const i0 = Math.max(0, Math.ceil(((from ?? s.start) - s.start) / s.stepMs));
  const i1 = Math.min(s.values.length - 1, Math.floor(((to ?? Infinity) - s.start) / s.stepMs));
  for (let i = i0; i <= i1; i++) out.push({ t: s.start + i * s.stepMs, v: s.values[i] });
  return out;
}

export function days(s: Series): string[] {
  const out: string[] = [];
  const last = localDay(s.start + (s.values.length - 1) * s.stepMs);
  for (let d = localDay(s.start); d <= last; d = localDay(dayStart(d) + 86_400_000)) out.push(d);
  return out;
}

export type Bucket = { start: string; avg: number | null; min: number | null; max: number | null; samples: number };

// Averages per bucket; a bucket without samples is "no data" (null), never zero.
export function aggregate(s: Series, day: string | null, bucketMin: 1 | 15 | 60): Bucket[] {
  const from = day ? dayStart(day) : s.start;
  const to = day ? dayStart(day) + 86_400_000 - 1 : s.start + (s.values.length - 1) * s.stepMs;
  const size = bucketMin * 60_000;
  const buckets = new Map<number, number[]>();
  for (let b = Math.floor((from - TZ_OFFSET_MS) / size) * size + TZ_OFFSET_MS; b <= to; b += size) buckets.set(b, []);
  for (const p of points(s, from, to)) {
    if (p.v === null) continue;
    buckets.get(Math.floor((p.t - TZ_OFFSET_MS) / size) * size + TZ_OFFSET_MS)?.push(p.v);
  }
  return [...buckets].map(([b, vs]) => ({
    start: `${localDay(b)} ${localTime(b)}`,
    avg: vs.length ? Math.round(vs.reduce((a, x) => a + x, 0) / vs.length) : null,
    min: vs.length ? Math.min(...vs) : null,
    max: vs.length ? Math.max(...vs) : null,
    samples: vs.length,
  }));
}

export type Drop = { start: string; end: string; fromValue: number; lowestValue: number; pct: number; minutes: number; kind: "recurring" | "abnormal" };

// R4: value at least minPct below the value windowMin earlier, inside operating hours.
// Consecutive flagged samples are merged into one event.
export function findDrops(s: Series, from?: number, to?: number, minPct = DROP_RULE.minPct): Drop[] {
  const lag = (DROP_RULE.windowMin * 60_000) / s.stepMs;
  const pts = points(s, from, to);
  const drops: Drop[] = [];
  let open: (Drop & { lastT: number }) | null = null;
  pts.forEach((p, i) => {
    const before = i >= lag ? pts[i - lag].v : null;
    const hour = local(p.t).getUTCHours();
    const inHours = hour >= DROP_RULE.fromHour && hour < DROP_RULE.toHour;
    const pct = p.v !== null && before ? ((before - p.v) / before) * 100 : 0;
    if (inHours && pct >= minPct && p.v !== null && before) {
      if (open && p.t - open.lastT <= 60_000) {
        open.lastT = p.t;
        open.end = localTime(p.t);
        if (p.v < open.lowestValue) open.lowestValue = p.v;
        open.pct = Math.max(open.pct, Math.round(pct * 10) / 10);
      } else {
        if (open) drops.push(close(open));
        open = { start: `${localDay(p.t)} ${localTime(p.t)}`, end: localTime(p.t), fromValue: before, lowestValue: p.v, pct: Math.round(pct * 10) / 10, minutes: 0, kind: "abnormal", lastT: p.t };
      }
    }
  });
  if (open) drops.push(close(open));
  return classify(drops);
}

// Recurring = a drop at about the same local time on several days: a pattern, not an incident.
function classify(drops: Drop[]): Drop[] {
  const minute = (d: Drop) => Number(d.start.slice(11, 13)) * 60 + Number(d.start.slice(14, 16));
  return drops.map((d) => {
    const sameTimeDays = new Set(drops.filter((o) => Math.abs(minute(o) - minute(d)) <= DROP_RULE.recurringToleranceMin).map((o) => o.start.slice(0, 10)));
    return { ...d, kind: sameTimeDays.size >= DROP_RULE.recurringDays ? "recurring" : "abnormal" };
  });
}
function close(d: Drop & { lastT: number }): Drop {
  // kind is set later by classify().
  const { lastT, ...rest } = d;
  const startT = Date.parse(`${d.start.replace(" ", "T")}:00Z`) - TZ_OFFSET_MS;
  return { ...rest, minutes: Math.max(1, Math.round((lastT - startT) / 60_000)) };
}

export type Gap = { start: string; end: string; minutes: number; expected: boolean };

// Runs of missing samples longer than one minute. Night gaps are expected (monitoring off).
export function findGaps(s: Series): Gap[] {
  const gaps: Gap[] = [];
  let runStart: number | null = null;
  points(s).forEach((p, i, all) => {
    if (p.v === null && runStart === null) runStart = p.t;
    if ((p.v !== null || i === all.length - 1) && runStart !== null) {
      const end = p.t;
      const minutes = Math.round((end - runStart) / 60_000);
      if (minutes > 1) {
        const expected = minuteOfDay(runStart) < 30 && minuteOfDay(end) <= MONITORED_FROM_MIN + 1;
        gaps.push({ start: `${localDay(runStart)} ${localTime(runStart)}`, end: `${localDay(end)} ${localTime(end)}`, minutes, expected });
      }
      runStart = null;
    }
  });
  return gaps;
}

export type DayStats = {
  day: string;
  complete: boolean;
  peak: number | null;
  peakTime: string | null;
  coveragePct: number;
  drops: number; // abnormal only
  recurringDrops: number;
  unexpectedGapMinutes: number;
};

export function dailyStats(s: Series): DayStats[] {
  const lastT = s.start + (s.values.length - 1) * s.stepMs;
  const drops = findDrops(s);
  const gaps = findGaps(s).filter((g) => !g.expected);
  return days(s).map((day) => {
    const from = dayStart(day);
    const pts = points(s, from, from + 86_400_000 - 1);
    const monitored = pts.filter((p) => minuteOfDay(p.t) >= MONITORED_FROM_MIN);
    const present = monitored.filter((p) => p.v !== null);
    const peak = present.reduce<Point | null>((a, p) => (!a || p.v! > a.v! ? p : a), null);
    // Complete = monitoring covered the whole day window (starts by ~06:12 and reaches midnight).
    const complete = s.start <= from + (MONITORED_FROM_MIN + 1) * 60_000 && lastT >= from + 86_400_000 - s.stepMs;
    return {
      day,
      complete,
      peak: peak?.v ?? null,
      peakTime: peak ? localTime(peak.t) : null,
      coveragePct: monitored.length ? Math.round((present.length / monitored.length) * 1000) / 10 : 0,
      drops: drops.filter((d) => d.kind === "abnormal" && d.start.startsWith(day)).length,
      recurringDrops: drops.filter((d) => d.kind === "recurring" && d.start.startsWith(day)).length,
      unexpectedGapMinutes: gaps.filter((g) => g.start.startsWith(day)).reduce((a, g) => a + g.minutes, 0),
    };
  });
}

export function periodSummary(s: Series) {
  const stats = dailyStats(s);
  const complete = stats.filter((d) => d.complete && d.peak !== null);
  const peak = stats.reduce<DayStats | null>((a, d) => (d.peak !== null && (!a || d.peak > a.peak!) ? d : a), null);
  const hours = complete.map((d) => d.peakTime!.slice(0, 2));
  const typicalHour = hours.sort((a, b) => hours.filter((h) => h === b).length - hours.filter((h) => h === a).length)[0] ?? null;
  const monitored = stats.reduce((a, d) => a + d.coveragePct, 0) / (stats.length || 1);
  const last = s.start + (s.values.length - 1) * s.stepMs;
  return {
    from: `${localDay(s.start)} ${localTime(s.start)}`,
    to: `${localDay(last)} ${localTime(last)}`,
    days: stats.length,
    peak: peak ? { value: peak.peak, day: peak.day, time: peak.peakTime } : null,
    avgDailyPeak: complete.length ? Math.round(complete.reduce((a, d) => a + d.peak!, 0) / complete.length) : null,
    typicalPeakHour: typicalHour ? `${typicalHour}:00` : null,
    completeDays: complete.length,
    abnormalDrops: findDrops(s).filter((d) => d.kind === "abnormal").length,
    recurringDrops: findDrops(s).filter((d) => d.kind === "recurring").length,
    coveragePct: Math.round(monitored * 10) / 10,
    dropRule: `caída ≥ ${DROP_RULE.minPct}% frente a ${DROP_RULE.windowMin} min antes, entre ${DROP_RULE.fromHour}:00 y ${DROP_RULE.toHour}:00`,
  };
}

// R9: the same 5-minute window (time ± 2 min) on every day, to tell an incident from a normal pattern.
export function compareSameTime(s: Series, day: string, time: string) {
  const [h, m] = time.split(":").map(Number);
  const valueAt = (d: string) => {
    const center = dayStart(d) + (h * 60 + m) * 60_000;
    const vs = points(s, center - 150_000, center + 150_000).flatMap((p) => (p.v === null ? [] : [p.v]));
    return vs.length ? Math.round(vs.reduce((a, x) => a + x, 0) / vs.length) : null;
  };
  const all = days(s).map((d) => ({ day: d, value: valueAt(d) }));
  const target = all.find((x) => x.day === day)?.value ?? null;
  const others = all.filter((x) => x.day !== day && x.value !== null).map((x) => x.value!).sort((a, b) => a - b);
  const typical = others.length ? others[Math.floor(others.length / 2)] : null;
  return {
    day,
    time,
    // Explicit window and derived figures, so the model never has to compute them.
    window: "5 minutos: desde 2,5 minutos antes hasta 2,5 minutos después",
    windowMinutes: 5,
    minutesBefore: 2.5,
    minutesAfter: 2.5,
    value: target, // null = no data at that time
    typicalOtherDays: typical, // median of the other days
    deviationPct: target !== null && typical ? Math.round(((target - typical) / typical) * 1000) / 10 : null,
    // How many times the typical value is larger than this one (e.g. 2.3 = "2,3 veces menor").
    timesBelowTypical: target && typical ? Math.round((typical / target) * 10) / 10 : null,
    minOtherDays: others.length ? others[0] : null,
    maxOtherDays: others.length ? others[others.length - 1] : null,
    otherDays: all.filter((x) => x.day !== day),
  };
}
