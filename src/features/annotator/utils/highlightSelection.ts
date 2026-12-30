import { highlightBulletMarker } from "./highlightQuote";

type Glyph = { x: number; w: number; char: string };
type Fragment<T extends Glyph> = {
  rowId: number;
  top: number;
  bottom: number;
  chars: readonly T[];
};

type Gap = { left: number; right: number };
type Row<T extends Glyph> = Fragment<T> & {
  fragments: Fragment<T>[];
  gutter: number | null;
  region: number;
};

function adjacent<T extends Glyph>(upper: Row<T>, lower: Row<T>) {
  const height = Math.max(upper.bottom - upper.top, lower.bottom - lower.top);
  return lower.top - upper.top <= height * 2.4;
}

function gaps<T extends Glyph>(row: Row<T>, minimumWidth = 1.25): Gap[] {
  const em = row.bottom - row.top;
  const chars = row.chars;
  const result: Gap[] = [];
  const first = chars[0].x;
  const last = chars[chars.length - 1];

  for (let i = 1; i < chars.length; i++) {
    const previous = chars[i - 1];
    const left = previous.x + previous.w;
    const right = chars[i].x;
    if (right - left >= em * minimumWidth && left - first >= em * 2 && last.x + last.w - right >= em * 2) {
      result.push({ left, right });
    }
  }
  return result;
}

function confirmLocalGutters<T extends Glyph>(rows: Row<T>[]) {
  const bulletSpans = rows.map((row) => row.chars.flatMap((char, index) => {
    const next = row.chars[index + 1];
    if (!next || !highlightBulletMarker.test(char.char)) return [];
    // Keep an indented list marker attached to the following text.
    return next.x - char.x <= (row.bottom - row.top) * 2.4
      ? [{ left: char.x, right: next.x }]
      : [];
  }));
  const candidates = rows.map((row, index) => gaps(row, 0.45).filter((gap) =>
    !bulletSpans[index].some((span) => span.left <= gap.left && gap.right <= span.right),
  ));
  const scores = rows.map(() => 0);

  function crossesText(index: number, gutter: number) {
    return bulletSpans[index].some(({ left, right }) => left < gutter && gutter < right) ||
      rows[index].chars.some((char) => char.x < gutter && char.x + char.w > gutter);
  }

  for (const [index, row] of rows.entries()) {
    const height = row.bottom - row.top;
    const leftMargin = row.chars[0].x;
    const last = row.chars[row.chars.length - 1];
    for (const gap of candidates[index]) {
      if (gap.left - leftMargin < height * 5 || last.x + last.w - gap.right < height * 5) continue;

      // A heading may start before its prose margin. Try both edges and
      // the middle so the surrounding rows can establish a common boundary.
      const inset = Math.min(height * 0.35, (gap.right - gap.left) / 3);
      for (const gutter of [gap.left + inset, (gap.left + gap.right) / 2, gap.right - inset]) {
        confirmCandidate(index, gap, gutter, height, leftMargin);
      }
    }
  }

  function confirmCandidate(index: number, gap: Gap, gutter: number, height: number, leftMargin: number) {
    let support = 1;
    let clearance = Math.min(gap.right - gap.left, height * 2);
    let first = index;
    let end = index;

    for (const direction of [-1, 1]) {
      let unsupported = 0;
      for (let offset = 1; offset <= 6; offset++) {
        const next = index + offset * direction;
        const neighbor = rows[next];
        if (!neighbor || !adjacent(rows[Math.min(next, next - direction)], rows[Math.max(next, next - direction)])) break;
        if (crossesText(next, gutter)) break;

        const alignedGap = candidates[next].find((candidate) =>
          candidate.left < gutter && gutter < candidate.right &&
          (Math.abs(candidate.right - gap.right) <= height * 0.65 ||
            Math.abs(candidate.left - gap.left) <= height * 0.65) &&
          Math.abs(neighbor.chars[0].x - leftMargin) <= height * 2.2,
        );
        if (!alignedGap) {
          if (++unsupported > 2) break;
          continue;
        }

        unsupported = 0;
        support++;
        clearance += Math.min(alignedGap.right - alignedGap.left, height * 2);
        first = Math.min(first, next);
        end = Math.max(end, next);
      }
    }

    // A few justified word spaces can align by accident. Require a
    // sustained edge before overriding the more conservative row rules.
    if (support < 4) return;
    const score = support + clearance / (height * support * 2);
    for (let i = first; i <= end; i++) {
      if (score <= scores[i]) continue;
      scores[i] = score;
      rows[i].gutter = gutter;
    }
  }

  // Carry the confirmed boundary onto aligned headings or short lines at
  // the edge of a block, provided the glyphs leave that boundary open.
  for (const [index, row] of rows.entries()) {
    if (scores[index]) continue;
    for (const neighborIndex of [index - 1, index + 1]) {
      if (!scores[neighborIndex]) continue;
      const neighbor = rows[neighborIndex];
      const gutter = neighbor.gutter;
      if (gutter === null) continue;
      if (!adjacent(rows[Math.min(index, neighborIndex)], rows[Math.max(index, neighborIndex)])) continue;
      if (crossesText(index, gutter)) continue;
      const height = row.bottom - row.top;
      const aligned = [false, true].some((rightSide) => {
        const start = row.chars.find((char) => (char.x >= gutter) === rightSide);
        const other = neighbor.chars.find((char) => (char.x >= gutter) === rightSide);
        return start && other && Math.abs(start.x - other.x) <= height * 2.2;
      });
      if (!aligned) continue;
      row.gutter = gutter;
      break;
    }
  }

  // A short last line opposite a heading or bullet may have neither of
  // the prose edges used to confirm a candidate. Recover its boundary
  // from the nearest confirmed rows on both sides.
  for (let index = 1; index < rows.length - 1; index++) {
    if (rows[index].gutter !== null || rows[index - 1].gutter === null) continue;
    const start = index - 1;
    let end = index;
    while (end < rows.length && rows[end].gutter === null && end - index < 3) end++;
    const above = rows[start].gutter;
    const below = rows[end]?.gutter;
    const height = rows[index].bottom - rows[index].top;
    if (above === null || below == null || Math.abs(above - below) > height) continue;

    const span = rows.slice(start, end + 1);
    if (!span.every((row, i) => !i || adjacent(span[i - 1], row))) continue;
    const reference = (above + below) / 2;
    const probes = [reference, ...candidates.slice(index, end).flatMap((gaps) =>
      gaps.map(({ left, right }) => Math.max(left + height * 0.15, Math.min(reference, right - height * 0.15))),
    )];
    const gutter = probes
      .filter((x) => Math.abs(x - reference) <= height * 1.6)
      .sort((a, b) => Math.abs(a - reference) - Math.abs(b - reference))
      .find((x) => span.every((_, offset) => !crossesText(start + offset, x)));
    if (gutter === undefined) continue;
    for (let i = index; i < end; i++) rows[i].gutter = gutter;
  }

  function hasProseOnBothSides(row: Row<T>, gutter: number) {
    const height = row.bottom - row.top;
    return [false, true].every((rightSide) => {
      const chars = row.chars.filter((char) => (char.x >= gutter) === rightSide);
      const last = chars[chars.length - 1];
      return last && last.x + last.w - chars[0].x >= height * 5 &&
        chars.filter((char) => /\p{L}/u.test(char.char)).length >= 16;
    });
  }

  // Chart captions, ticks and legends can occupy both columns without
  // supplying aligned prose rows or regular vertical spacing.
  const proseRows = rows.map((row, i) =>
    scores[i] > 0 && row.gutter !== null && hasProseOnBothSides(row, row.gutter),
  );
  function hasMatchingProseNeighbor(index: number, gutter: number) {
    return [index - 1, index + 1].some((i) => {
      if (!proseRows[i]) return false;
      const neighbor = rows[i];
      return neighbor.gutter !== null &&
        adjacent(rows[Math.min(i, index)], rows[Math.max(i, index)]) &&
        Math.abs(neighbor.gutter - gutter) <= rows[index].bottom - rows[index].top;
    });
  }
  const connected = new Set<number>();
  let previousAnchor = -1;
  for (const [index, row] of rows.entries()) {
    const gutter = row.gutter;
    if (!proseRows[index] || gutter === null || !hasMatchingProseNeighbor(index, gutter)) continue;
    const start = previousAnchor;
    previousAnchor = index;
    if (start < 0 || index - start < 4) continue;
    const upper = rows[start];
    const upperGutter = upper.gutter;
    const height = Math.max(row.bottom - row.top, upper.bottom - upper.top);
    if (upperGutter === null || Math.abs(upperGutter - gutter) > height * 2 ||
        row.top - upper.bottom > height * 34) continue;

    const span = rows.slice(start, index + 1);
    if (!span.some((line, i) => line.gutter === null || (i > 0 && !adjacent(span[i - 1], line)))) continue;

    const reference = (upperGutter + gutter) / 2;
    let open: Gap[] = [{ left: reference - height * 1.6, right: reference + height * 1.6 }];
    for (const [offset, line] of span.entries()) {
      const occupied = [...line.chars.map((char) => ({ left: char.x, right: char.x + char.w })),
        ...bulletSpans[start + offset]];
      for (const ink of occupied) {
        open = open.flatMap((gap) => {
          if (ink.right <= gap.left || ink.left >= gap.right) return [gap];
          return [
            { left: gap.left, right: ink.left },
            { left: ink.right, right: gap.right },
          ].filter(({ left, right }) => right - left >= height * 0.15);
        });
        if (!open.length) break;
      }
      if (!open.length) break;
    }
    // A continuous line crossing the corridor marks a real layout break.
    const corridor = open.reduce<Gap | undefined>((best, gap) =>
      !best || gap.right - gap.left > best.right - best.left ? gap : best, undefined);
    if (!corridor) continue;
    const boundary = (corridor.left + corridor.right) / 2;
    for (let i = start + 1; i < index; i++) rows[i].gutter = boundary;
    for (let i = start + 1; i <= index; i++) connected.add(i);
  }
  return connected;
}

function chartGaps<T extends Glyph>(row: Row<T>) {
  const height = row.bottom - row.top;
  const first = row.chars[0];
  const result: Gap[] = [];
  for (let i = 1; i < row.chars.length; i++) {
    const previous = row.chars[i - 1];
    const left = previous.x + previous.w;
    const right = row.chars[i].x;
    if (right - left < height * 1.5 || left - first.x < height * 5) continue;

    // Sparse numeric labels are valid neighbors of a prose column even
    // when they do not form a consistently aligned column themselves.
    const prefix = row.chars.slice(0, i).map((char) => char.char).join("");
    const suffix = row.chars.slice(i).map((char) => char.char).join("");
    if (/\p{L}{3}/u.test(prefix) && /\d/.test(suffix) && !/\p{L}{3}/u.test(suffix)) {
      result.push({ left, right });
    }
  }
  return result;
}

function findSingleChartRows<T extends Glyph>(rows: Row<T>[], pageWidth: number) {
  const text = rows.map((row) => row.chars.map((char) => char.char).join(""));
  const isTick = (line: string) => /^\s*[−+\-]?\s*\d+(?:[.,]\d+)?\s*%\s*$/u.test(line);
  const chartRows = new Set<number>();
  const midpoint = pageWidth / 2;

  for (let start = 0; start < rows.length; start++) {
    if (!isTick(text[start]) || (start > 0 && isTick(text[start - 1]))) continue;
    const axis = rows[start];
    const height = axis.bottom - axis.top;
    const leftSide = axis.chars[0].x < midpoint;
    const sameSide = (row: Row<T>) => row.chars.every((char) =>
      leftSide ? char.x + char.w <= midpoint : char.x >= midpoint,
    );

    let next = start + 1;
    while (next < rows.length && isTick(text[next]) &&
           rows[next].top - rows[next - 1].top <= height * 5 &&
           Math.abs(rows[next].chars[0].x - axis.chars[0].x) <= height * 2) next++;
    if (next - start < 4) continue;

    let hasQuarterLabels = false;
    for (let index = next; index < rows.length; index++) {
      const row = rows[index];
      if (row.top - axis.top > height * 55 || !sameSide(row)) break;
      hasQuarterLabels ||= /Q[1-4]\s*\/\s*\d{2}/iu.test(text[index]);
      const caption = /^\s*Gambar\s*\d+\s*/iu.exec(text[index]);
      if (!caption || !hasQuarterLabels) continue;
      if (!rows.slice(start, next).every(sameSide)) break;

      const captionX = row.chars[caption[0].length]?.x ?? row.chars[0].x;
      let end = index;
      while (end + 1 < rows.length && sameSide(rows[end + 1]) &&
             adjacent(rows[end], rows[end + 1]) &&
             Math.abs(rows[end + 1].chars[0].x - captionX) <= height) end++;

      for (let i = start; i <= end; i++) {
        rows[i].gutter = null;
        chartRows.add(i);
      }
      start = end;
      break;
    }
  }
  return chartRows;
}

function connectChartBesideProse<T extends Glyph>(
  rows: Row<T>[],
  pageWidth: number,
  connected: Set<number>,
) {
  const midpoint = pageWidth / 2;
  const step = pageWidth * 0.01;
  const offsets = [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5];
  const tick = /^\s*[−+\-]?\s*\d+(?:[.,]\d+)?\s*%?\s*$/u;
  const quarter = /Q[1-4]\s*\/\s*\d{2}/iu;
  const caption = /^\s*Gambar\s*\d+\s*/iu;
  const chartTitle = /^\s*Laju\s*Pertumbuhan/iu;
  const chartLegend = /\(q-to-q\)\s*\(y-on-y\)/iu;
  const text = (chars: readonly T[]) => chars.map((char) => char.char).join("");

  if (!rows.some((row) => /Gambar|Laju\s*Pertumbuhan/iu.test(text(row.chars)))) return;
  const matches: { first: number; start: number; end: number; gutter: number }[] = [];
  for (const offset of offsets) {
    const gutter = midpoint + offset * step;
    const sides = rows.map((row) => ({
      left: row.chars.filter((char) => char.x < gutter),
      right: row.chars.filter((char) => char.x >= gutter),
      blocked: row.chars.some((char, i) => {
        const next = row.chars[i + 1];
        const end = next && highlightBulletMarker.test(char.char) &&
          next.x - char.x <= (row.bottom - row.top) * 2.4
          ? next.x : char.x + char.w;
        return char.x < gutter && end > gutter;
      }),
    }));
    for (const side of ["left", "right"] as const) {
      const opposite = side === "left" ? "right" : "left";
      const chartText = sides.map((row) => text(row[side]));
      const axisStarts = sides.map((row, i) => {
        const chars = row[side];
        const height = rows[i].bottom - rows[i].top;
        const end = chars.findIndex((char, j) =>
          j > 0 && char.x - chars[j - 1].x - chars[j - 1].w > height * 1.1,
        );
        const run = end < 0 ? chars : chars.slice(0, end);
        return tick.test(text(run)) ? (chars[0]?.x ?? null) : null;
      });

      function addMatch(start: number, end: number) {
        let first = start;
        while (first > 0 && !sides[first - 1].blocked &&
               adjacent(rows[first - 1], rows[first]) &&
               (rows[first - 1].gutter !== null || sides[first - 1][opposite].length > 0)) first--;
        matches.push({ first, start, end, gutter });
      }

      // A chart can begin with a title and end with its legend instead
      // of a numbered caption. Confirm the axis and quarters inside that span.
      for (let start = 0; start < rows.length; start++) {
        if (sides[start].blocked || !chartTitle.test(chartText[start])) continue;
        const height = rows[start].bottom - rows[start].top;
        const axisPositions: number[] = [];
        let hasQuarters = false;
        let prose = 0;
        for (let i = start + 1; i < rows.length; i++) {
          if (sides[i].blocked || rows[i].top - rows[start].top > height * 34 ||
              chartTitle.test(chartText[i]) || caption.test(chartText[i])) break;
          const x = axisStarts[i];
          if (x !== null) axisPositions.push(x);
          hasQuarters ||= quarter.test(chartText[i]);
          if ((text(sides[i][opposite]).match(/\p{L}/gu)?.length ?? 0) >= 16) prose++;
          if (!chartLegend.test(chartText[i])) continue;

          const hasAxis = axisPositions.some((axisX) =>
            axisPositions.filter((tickX) => Math.abs(tickX - axisX) <= height).length >= 4,
          );
          if (hasQuarters && hasAxis && prose >= 4) addMatch(start, i);
          break;
        }
      }

      for (let start = 0; start < rows.length; start++) {
        const axisX = axisStarts[start];
        if (axisX === null || sides[start].blocked) continue;
        const height = rows[start].bottom - rows[start].top;
        let hits = 0;
        let prose = 0;
        let hasQuarters = false;

        for (let i = start; i < rows.length; i++) {
          if (sides[i].blocked || rows[i].top - rows[start].top > height * 34) break;
          const x = axisStarts[i];
          if (x !== null && Math.abs(x - axisX) <= height * 1.5) hits++;
          if (!hasQuarters && (text(sides[i][opposite]).match(/\p{L}/gu)?.length ?? 0) >= 16) prose++;
          hasQuarters ||= quarter.test(chartText[i]);
          const heading = caption.exec(chartText[i]);
          if (!heading) continue;
          if (!hasQuarters || hits < 4 || prose < 4) break;

          const captionX = sides[i][side][heading[0].length]?.x ?? sides[i][side][0].x;
          let end = i;
          while (end + 1 < rows.length && !sides[end + 1].blocked &&
                 adjacent(rows[end], rows[end + 1]) &&
                 Math.abs((sides[end + 1][side][0]?.x ?? Infinity) - captionX) <= height) end++;
          addMatch(start, end);
          start = end;
          break;
        }
      }
    }
  }

  // Prefer the boundary that remains open through the most preceding
  // rows, since chart labels often leave a wider gap than the prose.
  matches.sort((a, b) => (b.end - b.first) - (a.end - a.first));
  const assigned = new Set<number>();
  const accepted: typeof matches = [];
  for (const match of matches) {
    const { start, end, gutter } = match;
    if (accepted.some((chart) => start <= chart.end && chart.start <= end)) continue;
    accepted.push(match);
    for (let index = start; index <= end; index++) {
      rows[index].gutter = gutter;
      assigned.add(index);
      if (index > start) connected.add(index);
    }
  }

  // Extend into the prose only after every chart has claimed its own rows.
  // With stacked charts, a lead-in can overlap the preceding caption.
  for (const { first, start, gutter } of accepted) {
    for (let index = start - 1; index >= first; index--) {
      if (assigned.has(index)) {
        const previousGutter = rows[index].gutter;
        if (previousGutter !== null &&
            Math.abs(previousGutter - gutter) <= rows[index + 1].bottom - rows[index + 1].top) {
          connected.add(index + 1);
        }
        break;
      }
      rows[index].gutter = gutter;
      assigned.add(index);
      connected.add(index + 1);
    }
  }
}

function connectProseAtColumnEdges<T extends Glyph>(rows: Row<T>[], connected: Set<number>) {
  const detected = rows.map((row) => row.gutter);
  const repaired = new Set<number>();
  function proseStarts(row: Row<T>, gutter: number) {
    return [false, true].map((right) => {
      const letters = row.chars.filter((char) => (char.x >= gutter) === right && /\p{L}/u.test(char.char));
      return letters.length >= 4 ? letters[0].x : null;
    });
  }

  for (let index = 0; index < rows.length - 1; index++) {
    const gutter = detected[index];
    const next = detected[index + 1];
    const height = rows[index].bottom - rows[index].top;
    if (gutter === null || next === null || Math.abs(gutter - next) > height ||
        !adjacent(rows[index], rows[index + 1])) continue;
    const margins = rows.slice(index, index + 2).map((row) => proseStarts(row, gutter));
    // Both rows must support the split. A source line or a chart label on
    // one side alone cannot confirm a gap inside the neighboring prose.
    if (margins.some((starts) => starts.some((start) => start === null))) continue;

    for (const direction of [-1, 1]) {
      let previous = direction < 0 ? index : index + 1;
      let previousMargins = margins[direction < 0 ? 0 : 1];
      for (let current = previous + direction; rows[current]; current += direction) {
        const row = rows[current];
        const em = Math.max(height, row.bottom - row.top);
        const distance = Math.abs(row.top - rows[previous].top);
        if (distance > em * 2.8 || repaired.has(current)) break;
        const existing = row.gutter;
        if (existing !== null && Math.abs(existing - gutter) <= em &&
            distance <= em * 2.4) break;

        // A glyph or a list marker and its text may span a candidate boundary.
        const splitText = row.chars.some((char, i) => {
          const following = row.chars[i + 1];
          const end = following && highlightBulletMarker.test(char.char) &&
            following.x - char.x <= em * 2.4 ? following.x : char.x + char.w;
          return char.x < gutter && end > gutter;
        });
        if (splitText) break;
        const starts = proseStarts(row, gutter);
        const sides = [false, true].map((right) => row.chars.some((char) => (char.x >= gutter) === right));
        const aligned = starts.some((start, side) => start !== null &&
          [previousMargins, ...margins].some((reference) =>
            reference[side] !== null && Math.abs(start - reference[side]) <= em * 3.2,
          ));
        if (!aligned || (sides.every(Boolean) && starts.some((start) => start === null))) break;
        if (sides.every(Boolean) && !gaps(row, 0.45).some((gap) => gap.left <= gutter && gutter <= gap.right)) break;

        if (existing === null || Math.abs(existing - gutter) > em) {
          row.gutter = gutter;
          repaired.add(current);
        }
        connected.add(Math.max(current, previous));
        previous = current;
        previousMargins = starts;
      }
    }
  }
}

function groupWrappedTableCaptions<T extends Glyph>(rows: Row<T>[], pageWidth: number) {
  const captions = new Map<number, number>();
  for (let start = 0; start + 1 < rows.length; start++) {
    const title = rows[start];
    const first = title.chars[0];
    const last = title.chars[title.chars.length - 1];
    const right = last.x + last.w;
    if (right - first.x < pageWidth * 0.5) continue;
    const prefix = /^\s*Tabel\s*\d+(?:[.-]\d+)*\s*/iu.exec(title.chars.map((char) => char.char).join(""));
    if (!prefix) continue;
    const textStart = title.chars[prefix[0].length];
    if (!textStart) continue;

    const height = title.bottom - title.top;
    let end = start;
    for (let i = start + 1; i < rows.length; i++) {
      const row = rows[i];
      const lineHeight = row.bottom - row.top;
      const lineStart = row.chars[0].x;
      const lineLast = row.chars[row.chars.length - 1];
      if (row.top - rows[end].top > height * 1.65 ||
          Math.abs(lineHeight - height) > height * 0.3 ||
          Math.abs(lineStart - textStart.x) > height ||
          lineLast.x + lineLast.w > right + height ||
          gaps(row, 1.75).length > 0) break;
      end = i;
    }
    if (end === start) continue;

    // The hanging indent belongs to the title even when the grid below
    // would give that short line a column boundary.
    for (let i = start; i <= end; i++) {
      rows[i].gutter = null;
      captions.set(i, start);
    }
    start = end;
  }
  return captions;
}

function groupCenteredChartTitles<T extends Glyph>(
  rows: Row<T>[],
  pageWidth: number,
  blocks: Map<number, number>,
) {
  const periodAndUnit = /^\s*(?:(?:(?:Triwulan|Kuartal|Semester)\s*(?:[IVX]+|\d+)\s*[/–-]?\s*|Tahun\s*)?\d{4}\s*)?\(\s*(?:persen|%)\s*\)\s*$/iu;
  for (let i = 0; i + 2 < rows.length; i++) {
    const title = rows[i];
    const subtitle = rows[i + 1];
    const next = rows[i + 2];
    const height = title.bottom - title.top;
    if (blocks.has(i) || blocks.has(i + 1) ||
        title.fragments.length !== 1 || subtitle.fragments.length !== 1 ||
        subtitle.top - title.top > height * 1.65 ||
        Math.abs(subtitle.bottom - subtitle.top - height) > height * 0.3 ||
        next.top - subtitle.bottom < height) continue;

    const first = title.chars[0];
    const last = title.chars[title.chars.length - 1];
    const titleRight = last.x + last.w;
    if (titleRight - first.x < pageWidth * 0.35 ||
        first.x >= pageWidth / 2 || titleRight <= pageWidth / 2) continue;

    const subtitleLast = subtitle.chars[subtitle.chars.length - 1];
    const subtitleCenter = (subtitle.chars[0].x + subtitleLast.x + subtitleLast.w) / 2;
    if (Math.abs(subtitleCenter - (first.x + titleRight) / 2) > height ||
        !periodAndUnit.test(subtitle.chars.map((char) => char.char).join(""))) continue;

    // The centered period and unit belong to the title above the diagram.
    title.gutter = null;
    subtitle.gutter = null;
    blocks.set(i, i);
    blocks.set(i + 1, i);
    i++;
  }
}

function groupPageNumberLists<T extends Glyph>(
  rows: Row<T>[],
  pageWidth: number,
  blocks: Map<number, number>,
) {
  const entryEnd = /[.\u2024\u2026](?:\s*[.\u2024\u2026]){4,}\s*(?:\d{1,4}|[ivxlcdm]{1,7})\s*$/iu;
  const heading = /^\s*DAFTAR\s*(?:ISI|GAMBAR|TABEL|LAMPIRAN)\s*$/iu;
  const text = rows.map((row) => row.chars.map((char) => char.char).join(""));
  const entries = rows.flatMap((row, index) => {
    const last = row.chars[row.chars.length - 1];
    const right = last.x + last.w;
    return right - row.chars[0].x >= pageWidth * 0.52 && entryEnd.test(text[index])
      ? [{ index, right }] : [];
  });
  for (let i = 0; i < entries.length;) {
    const first = entries[i++];
    const firstRow = rows[first.index];
    const height = firstRow.bottom - firstRow.top;
    let last = first;
    const nextEntryFits = ({ index, right }: typeof first) => {
      const rowDistance = index - last.index;
      // A wrapped entry can become one tall row at low zoom and lose
      // its recognizable dot sequence while neighboring entries still agree.
      return rowDistance <= 3 &&
        rows[index].top - rows[last.index].top <= height * (rowDistance + 4) &&
        Math.abs(right - first.right) <= height;
    };

    let count = 1;
    while (i < entries.length && nextEntryFits(entries[i])) {
      last = entries[i++];
      count++;
    }
    if (count < 3) continue;

    let start = first.index;
    for (let j = first.index - 1; j >= Math.max(0, first.index - 3); j--) {
      if (firstRow.top - rows[j].top > height * 8) break;
      if (heading.test(text[j])) {
        start = j;
        break;
      }
    }

    // A title and its right-aligned page number are one entry, including
    // wrapped titles and line breaks between groups of entries.
    for (let index = start; index <= last.index; index++) {
      rows[index].gutter = null;
      blocks.set(index, start);
    }
  }
}

export function buildHighlightRows<T extends Glyph>(
  fragments: readonly Fragment<T>[],
  pageWidth: number,
): Row<T>[] {
  const rows: Row<T>[] = [];
  for (const fragment of fragments) {
    if (!fragment.chars.length) continue;
    const last = rows[rows.length - 1];
    if (last?.rowId === fragment.rowId) {
      last.fragments.push(fragment);
      last.top = Math.min(last.top, fragment.top);
      last.bottom = Math.max(last.bottom, fragment.bottom);
      last.chars = [...last.chars, ...fragment.chars];
    } else {
      rows.push({ ...fragment, fragments: [fragment], gutter: null, region: 0 });
    }
  }

  for (const row of rows) row.chars = [...row.chars].sort((a, b) => a.x - b.x);
  const gapsByRow = rows.map((row) => gaps(row));
  const confidence = rows.map(() => 0);

  // A gutter needs repeated evidence from nearby rows with aligned right text.
  for (let i = 1; i < rows.length; i++) {
    const upper = rows[i - 1];
    const lower = rows[i];
    if (!adjacent(upper, lower)) continue;
    const em = Math.min(upper.bottom - upper.top, lower.bottom - lower.top);
    for (const a of gapsByRow[i - 1]) {
      for (const b of gapsByRow[i]) {
        const left = Math.max(a.left, b.left);
        const right = Math.min(a.right, b.right);
        const width = right - left;
        if (width < em || Math.abs(a.right - b.right) > em * 0.8) continue;
        for (const index of [i - 1, i]) {
          if (width <= confidence[index]) continue;
          confidence[index] = width;
          rows[index].gutter = (left + right) / 2;
        }
      }
    }
  }

  const chartGapsByRow = rows.map(chartGaps);
  for (let i = 0; i < rows.length; i++) {
    const upper = rows[i];
    for (let j = i + 1; j <= i + 2 && j < rows.length; j++) {
      const lower = rows[j];
      const em = Math.min(upper.bottom - upper.top, lower.bottom - lower.top);
      if (lower.top - upper.top > em * 3.2 ||
          Math.abs(upper.chars[0].x - lower.chars[0].x) > em * 1.6) continue;
      for (const a of chartGapsByRow[i]) {
        for (const b of chartGapsByRow[j]) {
          const left = Math.max(a.left, b.left);
          const right = Math.min(a.right, b.right);
          if (right - left < em * 1.5) continue;
          if (upper.gutter === null) upper.gutter = (left + right) / 2;
          if (lower.gutter === null) lower.gutter = (left + right) / 2;
        }
      }
    }
  }

  function leavesGutterOpen(row: Row<T>, index: number, gutter: number) {
    const last = row.chars[row.chars.length - 1];
    const onOneSide = row.chars[0].x >= gutter || last.x + last.w <= gutter;
    return onOneSide || gapsByRow[index].some(({ left, right }) => left <= gutter && gutter <= right);
  }

  function alignsWithGutter(row: Row<T>, neighbor: Row<T>, gutter: number) {
    const height = row.bottom - row.top;
    // Chart labels can be too short to establish a gutter, but can still
    // leave a confirmed gutter clear next to an aligned text column.
    const clearance = height * 0.4;
    const touchesGutter = row.chars.some(
      (char) => char.x < gutter + clearance && char.x + char.w > gutter - clearance,
    );
    if (touchesGutter) return false;

    return [false, true].some((rightSide) => {
      const first = row.chars.find((char) => (char.x >= gutter) === rightSide);
      const nearby = neighbor.chars.find((char) => (char.x >= gutter) === rightSide);
      return first && nearby && Math.abs(first.x - nearby.x) <= height * 1.6;
    });
  }

  // A bullet or indent can shift one edge of a gap without moving the gutter.
  // Extend confirmed gutters while nearby rows leave room at the same position.
  function extendGutters(direction: 1 | -1) {
    const start = direction === 1 ? 1 : rows.length - 2;
    for (let i = start; i >= 0 && i < rows.length; i += direction) {
      const row = rows[i];
      const neighbor = rows[i - direction];
      const gutter = neighbor.gutter;
      if (row.gutter !== null || gutter === null) continue;
      if (!(direction === 1 ? adjacent(neighbor, row) : adjacent(row, neighbor))) continue;

      if (leavesGutterOpen(row, i, gutter) || alignsWithGutter(row, neighbor, gutter)) {
        row.gutter = gutter;
      }
    }
  }
  extendGutters(1);
  extendGutters(-1);

  // A staggered row can regard a wide justified word gap as a gutter.
  // Correct a short shift when the surrounding rows agree on an open gutter.
  const detectedGutters = rows.map((row) => row.gutter);
  for (let i = 1; i < rows.length - 1; i++) {
    const row = rows[i];
    const above = detectedGutters[i - 1];
    const height = row.bottom - row.top;
    if (row.gutter === null || above === null || Math.abs(row.gutter - above) <= height) continue;

    for (let end = i + 1; end <= i + 2 && end < rows.length; end++) {
      const below = detectedGutters[end];
      if (below === null || Math.abs(above - below) > height) continue;
      const gutter = (above + below) / 2;
      const span = rows.slice(i, end);
      const staysOpen = span.every((line, offset) => {
        const index = i + offset;
        const detected = detectedGutters[index];
        return detected !== null && Math.abs(detected - gutter) > height &&
          adjacent(rows[index - 1], line) && leavesGutterOpen(line, index, gutter);
      });
      if (staysOpen && adjacent(rows[end - 1], rows[end])) {
        for (const line of span) line.gutter = gutter;
        break;
      }
    }
  }

  // A couple of justified lines can look like two columns inside one paragraph.
  // If the prose above and below crosses that candidate gutter and shares the
  // same margins, keep the intervening lines in the same reading flow.
  for (let i = 1; i < rows.length - 1; i++) {
    const first = rows[i];
    const above = rows[i - 1];
    const gutter = first.gutter;
    if (gutter === null || above.gutter !== null || !adjacent(above, first)) continue;

    const height = first.bottom - first.top;
    let end = i + 1;
    while (end < rows.length && end - i <= 2) {
      const row = rows[end];
      if (row.gutter === null || Math.abs(row.gutter - gutter) > height ||
          !adjacent(rows[end - 1], row)) break;
      end++;
    }
    const below = rows[end];
    if (!below || below.gutter !== null || !adjacent(rows[end - 1], below)) continue;
    if (leavesGutterOpen(above, i - 1, gutter) || leavesGutterOpen(below, end, gutter)) continue;

    const margin = (row: Row<T>) => {
      const last = row.chars[row.chars.length - 1];
      return last.x + last.w;
    };
    const sameMargins = rows.slice(i - 1, end + 1).every((row) =>
      Math.abs(row.chars[0].x - below.chars[0].x) <= height * 2.2 &&
      Math.abs(margin(row) - margin(below)) <= height,
    );
    if (sameMargins) {
      for (let j = i; j < end; j++) rows[j].gutter = null;
    }
  }

  // Staggered chart labels can occupy a row on their own between two prose
  // lines. Bridge that row only when both sides confirm the same open gutter.
  for (let i = 1; i < rows.length - 1; i++) {
    const middle = rows[i];
    if (middle.gutter !== null) continue;
    const height = middle.bottom - middle.top;
    const first = middle.chars[0];
    const last = middle.chars[middle.chars.length - 1];
    for (let distance = 1; distance <= 2; distance++) {
      const above = rows[i - distance];
      const below = rows[i + distance];
      if (!above || !below || above.gutter === null || below.gutter === null) continue;
      if (Math.abs(above.gutter - below.gutter) > height) continue;

      const gutter = (above.gutter + below.gutter) / 2;
      const labelOnRight = first.x >= gutter;
      if (!labelOnRight && last.x + last.w > gutter) continue;
      const hasProse = (row: Row<T>) => row.chars
        .filter((char) => (char.x >= gutter) !== labelOnRight)
        .map((char) => char.char).join("").match(/\p{L}/gu)?.length ?? 0;
      if (hasProse(above) < 8 || hasProse(below) < 8) continue;

      const span = rows.slice(i - distance, i + distance + 1);
      const uninterrupted = span.every((row, index) =>
        (!index || adjacent(span[index - 1], row)) &&
        !row.chars.some((char) => char.x < gutter && char.x + char.w > gutter),
      );
      if (!uninterrupted) continue;

      for (const row of span.slice(1, -1)) row.gutter = gutter;
      break;
    }
  }

  const connectedChartRows = confirmLocalGutters(rows);
  connectChartBesideProse(rows, pageWidth, connectedChartRows);
  connectProseAtColumnEdges(rows, connectedChartRows);
  const singleChartRows = findSingleChartRows(rows, pageWidth);
  const fullWidthBlocks = groupWrappedTableCaptions(rows, pageWidth);
  groupPageNumberLists(rows, pageWidth, fullWidthBlocks);
  groupCenteredChartTitles(rows, pageWidth, fullWidthBlocks);

  let region = 0;
  for (const [i, row] of rows.entries()) {
    const previous = rows[i - 1];
    const block = fullWidthBlocks.get(i);
    if (previous && (block !== fullWidthBlocks.get(i - 1) || (block === undefined && (
      singleChartRows.has(i - 1) !== singleChartRows.has(i) ||
      (previous.gutter === null) !== (row.gutter === null) ||
      (row.gutter !== null && !connectedChartRows.has(i) && !adjacent(previous, row))
    )))) region++;
    row.region = region;
  }
  return rows;
}

function nearestRow<T extends Glyph>(rows: readonly Row<T>[], y: number) {
  let best = 0;
  let distance = Infinity;
  for (const [i, row] of rows.entries()) {
    const dy = Math.abs(y - (row.top + row.bottom) / 2);
    if (dy >= distance) continue;
    best = i;
    distance = dy;
  }
  return best;
}

function nearestColumnGlyph<T extends Glyph>(rows: readonly Row<T>[], rowIndex: number, x: number, y: number) {
  const origin = rows[rowIndex];
  if (origin.gutter === null) return null;
  let closest: { index: number; column: number } | null = null;
  let distance = Infinity;
  for (let index = Math.max(0, rowIndex - 2); index <= Math.min(rows.length - 1, rowIndex + 2); index++) {
    const row = rows[index];
    const gutter = row.gutter;
    if (row.region !== origin.region || gutter === null) continue;
    const height = row.bottom - row.top;
    const dy = Math.abs(y - (row.top + row.bottom) / 2);
    if (dy > height * 1.35 && index !== rowIndex) continue;
    for (const fragment of row.fragments) {
      for (const char of fragment.chars) {
        const center = char.x + char.w / 2;
        if ((center >= gutter) !== (x >= gutter)) continue;
        const dx = Math.max(char.x - x, x - char.x - char.w, 0);
        const score = dy * dy + Math.min(dx, height * 2) ** 2;
        if (score >= distance) continue;
        distance = score;
        closest = { index, column: Number(center >= gutter) };
      }
    }
  }
  return closest;
}

export function selectHighlightFragments<T extends Glyph>(
  rows: readonly Row<T>[],
  x1: number,
  y1: number,
  x2: number,
  y2: number,
) {
  if (!rows.length) return [];
  const nearestOrigin = nearestRow(rows, y1);
  const anchor = nearestColumnGlyph(rows, nearestOrigin, x1, y1);
  const originIndex = anchor?.index ?? nearestOrigin;
  const targetIndex = nearestRow(rows, y2);
  const origin = rows[originIndex];
  const columnId = anchor?.column ?? (origin.gutter === null ? null : Number(x1 >= origin.gutter));
  const first = Math.min(originIndex, targetIndex);
  const last = Math.max(originIndex, targetIndex);
  const forward = originIndex <= targetIndex;
  if (Math.max(y1, y2) < rows[first].top - 3 || Math.min(y1, y2) > rows[last].bottom + 3) {
    return [];
  }
  const targetGutter = rows[targetIndex].gutter;
  const crossesGutter = columnId !== null && targetGutter !== null
    && Number(x2 >= targetGutter) !== columnId;
  const towardRight = first === last ? x2 >= x1 : forward;
  const targetX = crossesGutter ? (towardRight ? Infinity : -Infinity) : x2;
  const selection: (Fragment<T> & { left: number; columnId: number | null })[] = [];

  for (let i = first; i <= last; i++) {
    const row = rows[i];
    if (row.region !== origin.region) continue;
    const minX = first === last ? Math.min(x1, targetX)
      : i === first ? (forward ? x1 : targetX) : -Infinity;
    const maxX = first === last ? Math.max(x1, targetX)
      : i === last ? (forward ? targetX : x1) : Infinity;
    const fragments = row.fragments.map((fragment) => ({
      ...fragment,
      chars: fragment.chars.filter((char) => {
        const center = char.x + char.w / 2;
        return columnId === null || row.gutter === null || Number(center >= row.gutter) === columnId;
      }),
    }));
    const rowLeft = Math.min(...fragments.flatMap((fragment) => fragment.chars.map((char) => char.x)));
    for (const fragment of fragments) {
      const chars = fragment.chars
        .filter((char) => char.x + char.w / 2 >= minX && char.x + char.w / 2 <= maxX)
        .sort((a, b) => a.x - b.x);
      if (chars.length) selection.push({ ...fragment, chars, left: rowLeft, columnId });
    }
  }

  return selection;
}
