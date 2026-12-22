// Turns the monitoring CSV exports (one row per metric, one column per 10 s sample) into one series.
// Pure functions: used by scripts/build-data.ts and by the tests.

export const STEP_MS = 10_000;

export type Series = {
  metric: string;
  stepMs: number;
  start: number; // epoch ms of values[0]
  values: (number | null)[]; // null = no sample at that instant
};

// Header cells look like "Sun Feb 01 2026 06:59:40 GMT-0500 (hora estándar de Colombia)".
export function parseHeaderTime(cell: string): number | null {
  const m = cell.match(/^\w{3} (\w{3} \d{2} \d{4} \d{2}:\d{2}:\d{2}) GMT([+-]\d{4})/);
  if (!m) return null;
  const t = Date.parse(`${m[1]} GMT${m[2]}`);
  return Number.isFinite(t) ? t : null;
}

export function parseCsv(text: string): { metric: string; samples: [number, number][] } {
  const [header, ...rows] = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  if (!header || !rows.length) throw new Error("Empty CSV");
  const times = header.split(",").slice(4).map(parseHeaderTime);
  const cells = rows[0].split(",");
  const samples: [number, number][] = [];
  cells.slice(4).forEach((v, i) => {
    const t = times[i];
    const n = Number(v);
    if (t !== null && v.trim() !== "" && Number.isFinite(n)) samples.push([t, n]);
  });
  return { metric: cells[1], samples };
}

// Overlapping files are fine; the same instant with two different values is not.
export function mergeSamples(files: { metric: string; samples: [number, number][] }[]): Series {
  const metrics = new Set(files.map((f) => f.metric));
  if (metrics.size !== 1) throw new Error(`Expected one metric, got ${[...metrics].join(", ")}`);
  const byTime = new Map<number, number>();
  for (const f of files)
    for (const [t, v] of f.samples) {
      const prev = byTime.get(t);
      if (prev !== undefined && prev !== v) throw new Error(`Conflicting values at ${new Date(t).toISOString()}`);
      byTime.set(t, v);
    }
  const times = [...byTime.keys()].sort((a, b) => a - b);
  if (!times.length) throw new Error("No samples");
  const start = times[0];
  const values: (number | null)[] = new Array((times.at(-1)! - start) / STEP_MS + 1).fill(null);
  for (const t of times) {
    if ((t - start) % STEP_MS) throw new Error(`Sample off the 10 s grid at ${new Date(t).toISOString()}`);
    values[(t - start) / STEP_MS] = byTime.get(t)!;
  }
  return { metric: [...metrics][0], stepMs: STEP_MS, start, values };
}

export type QualityReport = {
  filesRead: number;
  filesIgnored: number;
  cellsRead: number;
  uniqueSamples: number;
  overlappingCells: number; // same instant in more than one file, same value
  conflicts: number; // always 0: merging fails otherwise
  emptySlots: number; // instants without a sample, kept as null
  zeros: number;
};

export function qualityReport(files: { samples: [number, number][] }[], ignored: number, series: Series): QualityReport {
  const cellsRead = files.reduce((a, f) => a + f.samples.length, 0);
  const uniqueSamples = series.values.filter((v) => v !== null).length;
  return {
    filesRead: files.length,
    filesIgnored: ignored,
    cellsRead,
    uniqueSamples,
    overlappingCells: cellsRead - uniqueSamples,
    conflicts: 0,
    emptySlots: series.values.length - uniqueSamples,
    zeros: series.values.filter((v) => v === 0).length,
  };
}
