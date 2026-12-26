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

function gaps<T extends Glyph>(row: Row<T>): Gap[] {
  const em = row.bottom - row.top;
  const chars = row.chars;
  const result: Gap[] = [];
  const first = chars[0].x;
  const last = chars[chars.length - 1];

  for (let i = 1; i < chars.length; i++) {
    const previous = chars[i - 1];
    const left = previous.x + previous.w;
    const right = chars[i].x;
    if (right - left >= em * 1.25 && left - first >= em * 2 && last.x + last.w - right >= em * 2) {
      result.push({ left, right });
    }
  }
  return result;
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

export function buildHighlightRows<T extends Glyph>(
  fragments: readonly Fragment<T>[],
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
  const gapsByRow = rows.map(gaps);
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

  let region = 0;
  for (const [i, row] of rows.entries()) {
    const previous = rows[i - 1];
    if (previous && (
      (previous.gutter === null) !== (row.gutter === null) ||
      (row.gutter !== null && !adjacent(previous, row))
    )) region++;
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

export function selectHighlightFragments<T extends Glyph>(
  rows: readonly Row<T>[],
  x1: number,
  y1: number,
  x2: number,
  y2: number,
) {
  if (!rows.length) return [];
  const originIndex = nearestRow(rows, y1);
  const targetIndex = nearestRow(rows, y2);
  const origin = rows[originIndex];
  const columnId = origin.gutter === null ? null : Number(x1 >= origin.gutter);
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
