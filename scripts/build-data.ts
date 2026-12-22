// Builds data/availability.json from the folder of CSV exports.
//   npm run build-data -- "<folder with the CSV files>"
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { mergeSamples, parseCsv } from "../lib/ingest";

const dir = process.argv[2];
if (!dir) throw new Error("Pass the folder with the CSV files");
const files = readdirSync(dir).filter((f) => f.toLowerCase().endsWith(".csv"));
const series = mergeSamples(files.map((f) => parseCsv(readFileSync(join(dir, f), "utf8"))));
mkdirSync("data", { recursive: true });
writeFileSync("data/availability.json", JSON.stringify(series));
const present = series.values.filter((v) => v !== null).length;
console.log(`${files.length} files -> ${present} samples, ${series.values.length - present} empty slots, from ${new Date(series.start).toISOString()}`);
