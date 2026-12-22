// Builds data/availability.json and data/quality.json from the folder of CSV exports.
//   npm run build-data -- "<folder with the CSV files>"
// Steps: keep only .csv files -> parse wide rows -> merge on a 10 s grid (fails on conflicts) -> write series and quality report.
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { mergeSamples, parseCsv, qualityReport } from "../lib/ingest";

const dir = process.argv[2];
if (!dir) throw new Error("Pass the folder with the CSV files");
const entries = readdirSync(dir);
const csvs = entries.filter((f) => f.toLowerCase().endsWith(".csv") && statSync(join(dir, f)).isFile());
const files = csvs.map((f) => parseCsv(readFileSync(join(dir, f), "utf8")));
const series = mergeSamples(files);
const quality = qualityReport(files, entries.length - csvs.length, series);
mkdirSync("data", { recursive: true });
writeFileSync("data/availability.json", JSON.stringify(series));
writeFileSync("data/quality.json", JSON.stringify(quality, null, 2) + "\n");
console.log(quality);
