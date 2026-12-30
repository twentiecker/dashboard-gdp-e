export type HighlightQuoteChar = {
  char: string;
  x: number;
  w: number;
  h: number;
  spaceBefore: boolean;
};

export type HighlightQuoteLine = {
  chars: readonly HighlightQuoteChar[];
  rowId: number;
  columnId: number | null;
  top: number;
  bottom: number;
  left: number;
};

export const highlightBulletMarker = /^[\u0084•▪◦‣●■◼✓✔]/u;

function joinRowFragments(lines: readonly HighlightQuoteLine[]) {
  const rows: (HighlightQuoteLine & { chars: HighlightQuoteChar[] })[] = [];

  for (const line of lines) {
    const previous = rows[rows.length - 1];
    const firstChar = line.chars.find((char) => char.char.trim())?.char ?? "";

    // A wide word gap can divide one visual row into several highlight boxes.
    if (
      previous?.rowId === line.rowId &&
      previous.columnId === line.columnId &&
      !highlightBulletMarker.test(firstChar)
    ) {
      previous.chars.push(...line.chars);
      previous.top = Math.min(previous.top, line.top);
      previous.bottom = Math.max(previous.bottom, line.bottom);
      previous.left = Math.min(previous.left, line.left);
    } else {
      rows.push({ ...line, chars: [...line.chars] });
    }
  }

  return rows;
}

function readLine(chars: readonly HighlightQuoteChar[]) {
  let text = "";
  let previous: HighlightQuoteChar | undefined;
  let explicitSpace = false;

  for (const [index, current] of chars.entries()) {
    if (/^\s+$/u.test(current.char)) {
      explicitSpace = true;
      continue;
    }

    if (previous) {
      const gap = current.x - (previous.x + previous.w);
      const wordGap = gap >= Math.min(current.h, previous.h) * 0.11;
      const nextChar = chars[index + 1]?.char ?? "";
      const end = text.slice(-2);
      const followsSentence =
        (/[!?]$/u.test(end) && /^\p{L}$/u.test(current.char)) ||
        (/[\p{Ll}\p{N}]\.$/u.test(end) &&
          /^\p{Lu}$/u.test(current.char) &&
          /^\p{Ll}$/u.test(nextChar));
      const followsComma = /[,;]$/u.test(end) && /^\p{L}$/u.test(current.char);
      const numberContinues = /\p{N}[.,]$/u.test(end) && /^\p{N}$/u.test(current.char);
      const tightPunctuation =
        /^[.,;:!?%\])}]/u.test(current.char) ||
        /[(\[{]$/u.test(end) ||
        /[-/–]$/u.test(end) ||
        /^[-/–]/u.test(current.char) ||
        numberContinues;

      if (
        explicitSpace ||
        current.spaceBefore ||
        (!tightPunctuation && (wordGap || followsSentence || followsComma))
      ) {
        text += " ";
      }
    }

    text += current.char;
    previous = current;
    explicitSpace = false;
  }

  return text;
}

export function formatHighlightQuote(lines: readonly HighlightQuoteLine[]) {
  let quote = "";
  let previous: { line: HighlightQuoteLine; text: string } | undefined;

  for (const line of joinRowFragments(lines)) {
    const text = readLine(line.chars);
    if (!text) continue;

    if (previous) {
      const last = previous.line;
      const height = Math.max(last.bottom - last.top, line.bottom - line.top);
      const newParagraph =
        line.rowId === last.rowId ||
        (line.columnId !== null && last.columnId !== null && line.columnId !== last.columnId) ||
        highlightBulletMarker.test(text) ||
        line.top <= last.top ||
        line.top - last.bottom > height * 0.85 ||
        (line.left - last.left > height && /[.!?]$/u.test(previous.text));

      if (newParagraph) quote += "\n\n";
      else if (!/\p{L}[-\u00AD]$/u.test(previous.text) || !/^\p{L}/u.test(text)) {
        quote += " ";
      }
    }

    quote += text;
    previous = { line, text };
  }

  return quote;
}
