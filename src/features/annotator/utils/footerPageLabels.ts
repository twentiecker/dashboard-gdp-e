import type { TextContent } from "pdfjs-dist/types/src/display/api";
import type { PageViewport } from "pdfjs-dist";

type FooterCandidate = {
  label: string;
  value: number;
  style: "decimal" | "roman";
  bottom: number;
  explicit: boolean;
};

const pageWord = String.raw`(?:p\s*a\s*g\s*e|h\s*a\s*l(?:\s*a\s*m\s*a\s*n)?\.?)`;
const numberedFooter = new RegExp(
  `^(?:${pageWord}\\s*[:|–-]?\\s*([0-9]+|[ivxlcdm]+)|([0-9]+|[ivxlcdm]+)\\s*[:|–-]?\\s*${pageWord})$`,
  "i",
);
const romanNumeral = /^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/;
const romanValues: Record<string, number> = {
  I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000,
};

function parsePageNumber(label: string) {
  if (/^[0-9]{1,4}$/.test(label)) {
    return { value: Number(label), style: "decimal" as const };
  }
  const roman = label.toUpperCase();
  if (!roman || !romanNumeral.test(roman)) return null;

  const values = Array.from(roman, (letter) => romanValues[letter]!);
  const value = values.reduce(
    (sum, current, i) => sum + (current < (values[i + 1] ?? 0) ? -current : current),
    0,
  );
  return { value, style: "roman" as const };
}

export function readFooterCandidate(
  items: Readonly<TextContent["items"]>,
  viewport: PageViewport,
): FooterCandidate | null {
  const rows: { bottom: number; items: { x: number; text: string }[] }[] = [];

  for (const item of items) {
    if (!("str" in item)) continue;
    const text = item.str.trim();
    if (!text) continue;
    const [x, y] = viewport.convertToViewportPoint(
      item.transform[4],
      item.transform[5],
    );
    const bottom = 1 - y / viewport.height;
    if (bottom < 0 || bottom > 0.12) continue;

    const row = rows.find((line) => Math.abs(bottom - line.bottom) < 0.003);
    if (row) row.items.push({ x, text });
    else rows.push({ bottom, items: [{ x, text }] });
  }

  const explicit: FooterCandidate[] = [];
  const bare: FooterCandidate[] = [];
  for (const row of rows) {
    const text = row.items.sort((a, b) => a.x - b.x).map((item) => item.text).join(" ");
    const match = numberedFooter.exec(text);
    const label = match?.[1] ?? match?.[2] ?? text;
    const number = parsePageNumber(label);
    if (!number) continue;
    const candidate = { label, ...number, bottom: row.bottom, explicit: Boolean(match) };
    (match ? explicit : bare).push(candidate);
  }

  const candidates = explicit.length ? explicit : bare;
  return candidates.length === 1 ? candidates[0]! : null;
}

export function resolvePageLabels(
  pageCount: number,
  metadata: readonly string[] | null,
  footers: ReadonlyMap<number, FooterCandidate>,
): (string | null)[] {
  return Array.from({ length: pageCount }, (_, index) => {
    const label = metadata?.[index]?.trim();
    if (label) return label;

    const pageNumber = index + 1;
    const candidate = footers.get(pageNumber);
    if (!candidate) return null;
    if (candidate.explicit) return candidate.label;

    // A bare number needs a nearby footer with a compatible sequence.
    const corroborated = [-2, -1, 1, 2].some((offset) => {
      const other = footers.get(pageNumber + offset);
      if (!other || other.style !== candidate.style) return false;
      const step = (other.value - candidate.value) * Math.sign(offset);
      return step > 0 && step <= 2 * Math.abs(offset)
        && Math.abs(other.bottom - candidate.bottom) <= 0.025;
    });
    return corroborated ? candidate.label : null;
  });
}
