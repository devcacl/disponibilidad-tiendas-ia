// Single access point to the data: the merged series built by scripts/build-data.ts from the case CSVs.
import raw from "../data/availability.json";
import quality from "../data/quality.json";
import type { QualityReport, Series } from "./ingest";

const series = raw as Series;

// Shown on screen, so it stays in Spanish.
export const SOURCE = {
  name: "Monitoreo sintético de tiendas visibles",
  metric: series.metric,
  timeZone: "America/Bogota (GMT-5)",
  stepSeconds: series.stepMs / 1000,
};

export function getSeries(): Series {
  return series;
}

// Produced by the same pipeline run (scripts/build-data.ts).
export function getQuality(): QualityReport {
  return quality as QualityReport;
}
