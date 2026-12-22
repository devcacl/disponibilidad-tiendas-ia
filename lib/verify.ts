// Second barrier against made-up numbers: every number in the answer must appear
// in what the tools returned or in what the user wrote.
// It is a warning, not a guarantee: it does not check that a number is used in the right sense.

const NUMBER = /\d+(?:[.,]\d+)*/g;
// Clock times ("5:59", "15:24") are read as times, not as figures. Known limit: a made-up time is not flagged.
const CLOCK = /\b([01]?\d|2[0-3]):[0-5]\d\b/g;

// "1.234" can mean 1234 or 1,234: both readings are accepted.
function readings(text: string): { value: number; decimals: number }[] {
  const out = [{ value: Number(text.replace(/[.,]/g, "")), decimals: 0 }];
  const cut = Math.max(text.lastIndexOf("."), text.lastIndexOf(","));
  if (cut > 0) {
    const decimals = text.length - cut - 1;
    const integer = text.slice(0, cut).replace(/[.,]/g, "");
    out.push({ value: Number(`${integer}.${text.slice(cut + 1)}`), decimals });
  }
  return out;
}

export function unsupportedNumbers(answer: string, sources: unknown[]): string[] {
  const known = new Set<number>();
  for (const s of sources) {
    const text = typeof s === "string" ? s : (JSON.stringify(s) ?? "");
    for (const n of text.match(NUMBER) ?? []) {
      // In JSON the dot is always decimal; in free text both readings are accepted.
      if (typeof s === "string") readings(n).forEach((r) => known.add(r.value));
      else n.split(",").forEach((part) => known.add(Number(part)));
    }
  }
  const supported = (n: string) =>
    readings(n).some(({ value, decimals }) =>
      // Small integers: lists, hours and obvious counts.
      (decimals === 0 && value <= 12) ||
      [...known].some((k) =>
        // Equal after rounding, or the same ratio written as a percentage.
        [k, k * 100].some((x) => Math.abs(x - value) <= 0.5 * 10 ** -decimals + 1e-9),
      ),
    );
  return [...new Set(answer.replace(CLOCK, " ").match(NUMBER) ?? [])].filter((n) => !supported(n));
}

// R10: the chat shows plain text. Models sometimes add markdown anyway; remove the marks, keep the words.
export function toPlainText(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/(^|[^*\w])\*(?!\s)([^*\n]+?)\*(?!\w)/g, "$1$2")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*]\s+/gm, "• ")
    .replace(/`([^`]+)`/g, "$1");
}
