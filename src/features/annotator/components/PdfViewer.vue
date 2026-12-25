<script setup lang="ts">
import {
  ref,
  computed,
  reactive,
  onMounted,
  onUnmounted,
  watch,
  nextTick,
} from "vue";
import * as pdfjsLib from "pdfjs-dist";
import type { TextItem } from "pdfjs-dist/types/src/display/api";
import ZoomControls from "./ZoomControls.vue";
import CommentForm from "./CommentForm.vue";
import { useCommentStore } from "../stores/comment.store.js";
import { generateId } from "../utils/time.js";
import { readFooterCandidate, resolvePageLabels } from "../utils/footerPageLabels";
import {
  formatHighlightQuote,
  type HighlightQuoteChar,
  type HighlightQuoteLine,
} from "../utils/highlightQuote";
import type { AnnotationType, Rect } from "../types/comment/common.ts";
import type {
  PdfComment,
  SelectionRect,
  HighlightRange,
  CreateCommentPayloadDTO,
} from "../types/comment/comment.js";

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.mjs",
  import.meta.url,
).href;

const props = defineProps<{
  pdfUrl: string;
  documentId: string;
  status: string;
}>();
const emit = defineEmits<{
  "page-labels": [labels: (string | null)[]];
}>();
const store = useCommentStore();

// ─── PDF state ────────────────────────────────────────────────────────
const scrollContainer = ref<HTMLElement | null>(null);
const scale = ref(1.2);
const totalPages = ref(0);
const loadingPdf = ref(true);
let pdfDoc: pdfjsLib.PDFDocumentProxy | null = null;

const canvasRefs = ref(new Map<number, HTMLCanvasElement>());
const pageRefs = ref(new Map<number, HTMLElement>());
const pageSizes = ref(new Map<number, { w: number; h: number }>());

/**
 * Per-character rect in canvas-pixel space.
 * Each entry is ONE character from the PDF text content.
 * Splitting to character level gives maximum highlight precision.
 */

type BaseCharRect = HighlightQuoteChar & {
  y: number;
};

type BaseTextLine = {
  id: number;
  rowId: number;
  top: number;
  bottom: number;
  left: number;
  right: number;
  chars: BaseCharRect[];
  type?: "column" | "full-width";
  blockType?: "column" | "full-width";
};

type CharRect = BaseCharRect & {
  columnId: number;
  lineId: number;
  lineType: "column" | "full-width";
};

type ColumnInfo = {
  id: number;
  left: number;
  right: number;
};

type TextLine = Omit<BaseTextLine, "chars"> & {
  chars: CharRect[];
};

function isSameTextBlock(
  prev: BaseTextLine,
  current: BaseTextLine,
  columns: ColumnInfo[],
): boolean {
  const prevText = prev.chars
    .map((c) => c.char)
    .join("")
    .trim();
  const currentText = current.chars
    .map((c) => c.char)
    .join("")
    .trim();

  if (!prevText || !currentText) return false;

  // Jarak vertikal antar line
  const verticalGap = current.top - prev.bottom;

  // Kalau terlalu jauh, kemungkinan blok berbeda
  if (verticalGap > 12) return false;

  // --------------------------------------------
  // Apakah line sebelumnya full-width?
  // --------------------------------------------
  const prevFullWidth = prev.type === "full-width";

  // --------------------------------------------
  // Apakah line sekarang hanya mengisi kolom?
  // --------------------------------------------
  const currentColumn = findColumnForLine(current, columns);

  // --------------------------------------------
  // Kasus penting:
  //
  // full-width line
  //       ↓
  // column line
  //
  // Bisa jadi ini lanjutan paragraf.
  // --------------------------------------------
  if (prevFullWidth && current.type === "column") {
    if (currentColumn === 0) {
      return true;
    }
  }

  return false;
}

function findColumnForLine(line: BaseTextLine, columns: ColumnInfo[]): number {
  const center = (line.left + line.right) / 2;

  const column = columns.find((c) => center >= c.left && center <= c.right);

  return column?.id ?? 0;
}

function groupLinesIntoBlocks(
  lines: BaseTextLine[],
  columns: ColumnInfo[],
): BaseTextLine[][] {
  if (!lines.length) return [];

  const blocks: BaseTextLine[][] = [];

  let currentBlock: BaseTextLine[] = [lines[0]];

  for (let i = 1; i < lines.length; i++) {
    const prev = lines[i - 1];
    const current = lines[i];

    if (isSameTextBlock(prev, current, columns)) {
      currentBlock.push(current);
    } else {
      blocks.push(currentBlock);
      currentBlock = [current];
    }
  }

  blocks.push(currentBlock);

  return blocks;
}

function isFullWidthLine(line: BaseTextLine, columns: ColumnInfo[]): boolean {
  if (columns.length < 2) {
    return false;
  }

  const pageLeft = Math.min(...columns.map((c) => c.left));
  const pageRight = Math.max(...columns.map((c) => c.right));

  const lineWidth = line.right - line.left;
  const totalWidth = pageRight - pageLeft;

  if (totalWidth <= 0) {
    return false;
  }

  const coverage = lineWidth / totalWidth;

  // console.log("🔥 FULL WIDTH DEBUG", {
  //   text: line.chars.map((c) => c.char).join(""),

  //   lineLeft: Math.round(line.left),
  //   lineRight: Math.round(line.right),
  //   lineWidth: Math.round(lineWidth),

  //   pageLeft: Math.round(pageLeft),
  //   pageRight: Math.round(pageRight),
  //   totalWidth: Math.round(totalWidth),

  //   coverage: Number(coverage.toFixed(3)),

  //   leftMargin: Math.round(line.left - pageLeft),
  //   rightMargin: Math.round(pageRight - line.right),
  // });

  return coverage >= 0.75;
}

function crossesBulletSeparator(
  previous: BaseCharRect,
  current: BaseCharRect,
  bulletSeparators: number[],
): boolean {
  const previousRight = previous.x + previous.w;

  return bulletSeparators.some((separatorX) => {
    return previousRight <= separatorX && current.x >= separatorX;
  });
}

function groupCharsIntoLines(
  chars: BaseCharRect[],
  bulletSeparators: number[] = [],
): BaseTextLine[] {
  if (!chars.length) return [];

  const LINE_GAP = 8;
  const X_GAP = 25;

  // ------------------------------------------------------------
  // 1. Sort berdasarkan Y
  // ------------------------------------------------------------
  const sorted = [...chars].sort((a, b) => {
    const aMidY = a.y + a.h / 2;
    const bMidY = b.y + b.h / 2;

    return aMidY - bMidY;
  });

  // ------------------------------------------------------------
  // 2. Group berdasarkan Y
  // ------------------------------------------------------------
  const yGroups: BaseCharRect[][] = [];

  for (const ch of sorted) {
    const midY = ch.y + ch.h / 2;

    const lastGroup = yGroups[yGroups.length - 1];

    if (lastGroup) {
      // Gunakan karakter pertama sebagai anchor.
      // Jangan gunakan average seluruh group.
      const anchor = lastGroup[0];
      const anchorMidY = anchor.y + anchor.h / 2;

      if (Math.abs(midY - anchorMidY) < LINE_GAP) {
        lastGroup.push(ch);
        continue;
      }
    }

    yGroups.push([ch]);
  }

  // ------------------------------------------------------------
  // DEBUG Y GROUP
  // ------------------------------------------------------------
  // console.log("========== Y GROUP DEBUG ==========");

  // yGroups.forEach((group, index) => {
  //   const top = Math.min(...group.map((c) => c.y));
  //   const bottom = Math.max(...group.map((c) => c.y + c.h));
  //   const left = Math.min(...group.map((c) => c.x));
  //   const right = Math.max(...group.map((c) => c.x + c.w));

  //   const text = [...group]
  //     .sort((a, b) => a.x - b.x)
  //     .map((c) => c.char)
  //     .join("");

  //   console.log(index, {
  //     top: Math.round(top),
  //     bottom: Math.round(bottom),
  //     left: Math.round(left),
  //     right: Math.round(right),
  //     width: Math.round(right - left),
  //     chars: group.length,
  //     text,
  //   });
  // });

  // ------------------------------------------------------------
  // 3. Convert Y groups menjadi lines
  // ------------------------------------------------------------
  const lines: BaseTextLine[] = [];

  for (const [rowId, group] of yGroups.entries()) {
    const sortedX = [...group].sort((a, b) => a.x - b.x);

    let current: BaseCharRect[] = [];

    for (const ch of sortedX) {
      const previous = current[current.length - 1];

      if (previous) {
        const previousRight = previous.x + previous.w;
        const gap = ch.x - previousRight;

        const bulletBreak = crossesBulletSeparator(
          previous,
          ch,
          bulletSeparators,
        );

        const shouldSplit = bulletBreak || gap > X_GAP;

        if (shouldSplit) {
          lines.push({
            id: lines.length,
            rowId,
            top: Math.min(...current.map((c) => c.y)),
            bottom: Math.max(...current.map((c) => c.y + c.h)),
            left: Math.min(...current.map((c) => c.x)),
            right: Math.max(...current.map((c) => c.x + c.w)),
            chars: current,
          });

          current = [];
        }
      }

      current.push(ch);
    }

    if (current.length) {
      lines.push({
        id: lines.length,
        rowId,
        top: Math.min(...current.map((c) => c.y)),
        bottom: Math.max(...current.map((c) => c.y + c.h)),
        left: Math.min(...current.map((c) => c.x)),
        right: Math.max(...current.map((c) => c.x + c.w)),
        chars: current,
      });
    }
  }

  return lines;
}

const pageCharRects = new Map<number, CharRect[]>();
const pageColumns = new Map<number, ColumnInfo[]>();
const pageLineGroups = new Map<number, TextLine[]>();

type SearchPage = {
  text: string;
  chars: (CharRect | null)[];
  width: number;
  height: number;
};
type SearchMatch = { pageNum: number; index: number; rects: Rect[] };

const searchPages = new Map<number, SearchPage>();
const searchReady = ref(false);
const searchOpen = ref(false);
const searchQuery = ref("");
const searchInput = ref<HTMLInputElement | null>(null);
const searchButton = ref<HTMLButtonElement | null>(null);
const searchPanel = ref<HTMLElement | null>(null);
const activeSearchIndex = ref(0);

function normalizeSearchText(text: string) {
  return text.normalize("NFKC").toLowerCase().replace(/\s+/g, " ");
}

function indexSearchPage(
  pageNum: number,
  chars: CharRect[],
  { width, height }: pdfjsLib.PageViewport,
) {
  const indexed: SearchPage = { text: "", chars: [], width, height };
  let previous: CharRect | undefined;

  function append(text: string, rect: CharRect | null) {
    if (text === " " && (!indexed.text || indexed.text.endsWith(" "))) return;
    indexed.text += text;
    for (let i = 0; i < text.length; i++) indexed.chars.push(rect);
  }

  // Keep the PDF text order and use geometry to recover gaps between items.
  for (const char of chars) {
    const text = normalizeSearchText(char.char);
    if (text === " ") {
      append(" ", null);
      continue;
    }

    if (previous) {
      const height = Math.max(previous.h, char.h);
      const gap = char.x - (previous.x + previous.w);
      const rowChange = char.y - previous.y;
      if (
        (previous.columnId !== char.columnId && Math.abs(gap) > height) ||
        gap > height * 2 ||
        rowChange < -height ||
        rowChange > height * 2
      ) {
        append("\n", null);
      } else if (char.lineId !== previous.lineId || gap > height * 0.16) {
        append(" ", null);
      }
    }

    append(text, char);
    previous = char;
  }

  if (previous) searchPages.set(pageNum, indexed);
}

const searchTerm = computed(() => normalizeSearchText(searchQuery.value).trim());
const searchResults = computed(() => {
  const all: SearchMatch[] = [];
  const byPage = new Map<number, SearchMatch[]>();
  const term = searchTerm.value;
  if (!searchReady.value || !term) return { all, byPage };

  for (const [pageNum, page] of searchPages) {
    const matches: SearchMatch[] = [];
    let start = page.text.indexOf(term);
    while (start !== -1) {
      const lines = new Map<number, CharRect[]>();
      for (const char of page.chars.slice(start, start + term.length)) {
        if (!char) continue;
        const line = lines.get(char.lineId) ?? [];
        line.push(char);
        lines.set(char.lineId, line);
      }
      const rects = Array.from(lines.values(), (line) =>
        buildSelectionRect(line, page.width, page.height),
      );
      const match = { pageNum, index: all.length, rects };
      all.push(match);
      matches.push(match);
      start = page.text.indexOf(term, start + term.length);
    }
    if (matches.length) byPage.set(pageNum, matches);
  }

  return { all, byPage };
});

const searchCount = computed(() => searchResults.value.all.length);
const searchMessage = computed(() => {
  if (!searchReady.value) return "";
  if (searchPages.size === 0) return "PDF ini tidak memiliki teks yang bisa dicari.";
  if (!searchTerm.value) return "";
  if (!searchCount.value) return "Tidak ada hasil";
  return `${activeSearchIndex.value + 1} dari ${searchCount.value}`;
});

async function openSearch() {
  if (!searchReady.value) return;
  searchOpen.value = true;
  await nextTick();
  searchInput.value?.focus();
}

function closeSearch(restoreFocus = true) {
  searchOpen.value = false;
  searchQuery.value = "";
  activeSearchIndex.value = 0;
  if (restoreFocus) searchButton.value?.focus();
}

function moveSearchResult(direction: number) {
  const count = searchCount.value;
  if (!count) return;
  activeSearchIndex.value = (activeSearchIndex.value + direction + count) % count;
}

function handleSearchKey(event: KeyboardEvent) {
  if (event.key !== "Enter" || event.isComposing) return;
  event.preventDefault();
  moveSearchResult(event.shiftKey ? -1 : 1);
}

function handleSearchEscape(event: KeyboardEvent) {
  if (!searchOpen.value || event.isComposing) return;
  event.preventDefault();
  event.stopPropagation();
  closeSearch();
}

function scrollToSearchResult() {
  const match = searchResults.value.all[activeSearchIndex.value];
  const page = match && pageRefs.value.get(match.pageNum);
  const container = scrollContainer.value;
  const rect = match?.rects[0];
  if (!page || !container || !rect) return;

  const bounds = page.getBoundingClientRect();
  const viewport = container.getBoundingClientRect();
  const x = bounds.left - viewport.left + (rect.x / 100) * bounds.width;
  const y = bounds.top - viewport.top + (rect.y / 100) * bounds.height;
  const right = x + (rect.width / 100) * bounds.width;
  const panelBottom =
    searchPanel.value?.getBoundingClientRect().bottom ?? viewport.top;
  let left = container.scrollLeft;
  if (x < 16 || right > container.clientWidth - 16) left += x - 16;

  container.scrollTo({
    top: container.scrollTop + y - (panelBottom - viewport.top + 12),
    left,
  });
}

watch(searchTerm, () => {
  activeSearchIndex.value = 0;
});
watch([searchResults, activeSearchIndex], scrollToSearchResult, { flush: "post" });

function setCanvasRef(el: unknown, p: number) {
  if (el instanceof HTMLCanvasElement) canvasRefs.value.set(p, el);
}
function setPageRef(el: unknown, p: number) {
  if (el instanceof HTMLElement) pageRefs.value.set(p, el);
}

// ─── Mode ─────────────────────────────────────────────────────────────
type Mode = "area" | "highlight";
const mode = ref<Mode>("highlight");
function setMode(m: Mode) {
  mode.value = m;
  cancelAll();
}

// ─── Helpers ──────────────────────────────────────────────────────────
function layerSize(p: number) {
  const s = pageSizes.value.get(p);
  return s ? { width: s.w + "px", height: s.h + "px" } : {};
}
function pctStyle(r: { x: number; y: number; width: number; height: number }) {
  return {
    left: r.x + "%",
    top: r.y + "%",
    width: r.width + "%",
    height: r.height + "%",
  };
}
function areaCommentsForPage(p: number) {
  return store.comments.filter(
    (c) =>
      c.documentId === props.documentId &&
      c.pageNumber === p &&
      c.type === "area",
  );
}
function highlightCommentsForPage(p: number) {
  return store.comments.filter(
    (c) =>
      c.documentId === props.documentId &&
      c.pageNumber === p &&
      c.type === "highlight",
  ) as Array<
    PdfComment & {
      highlightRects?: Array<{
        x: number;
        y: number;
        width: number;
        height: number;
      }>;
    }
  >;
}

// ─── PDF load & render ────────────────────────────────────────────────
let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;

let loadVersion = 0;
let metadataPageLabels: string[] | null = null;
const footerCandidates = new Map<number, NonNullable<ReturnType<typeof readFooterCandidate>>>();

async function destroyPdf() {
  const resource = pdfDoc ?? loadingTask;
  loadingTask = null;
  pdfDoc = null;

  // Bersihkan state
  canvasRefs.value.clear();
  pageRefs.value.clear();
  pageSizes.value.clear();

  pageCharRects.clear();
  pageColumns.clear();
  pageLineGroups.clear();

  searchReady.value = false;
  searchPages.clear();
  metadataPageLabels = null;
  footerCandidates.clear();
  closeSearch(false);
  totalPages.value = 0;

  try {
    await resource?.destroy();
  } catch (e) {
    console.warn("Error destroying PDF:", e);
  }
}

async function loadPdf() {
  const currentVersion = ++loadVersion;

  loadingPdf.value = true;
  emit("page-labels", []);

  await destroyPdf();

  if (currentVersion !== loadVersion) return;

  try {
    const task = pdfjsLib.getDocument(props.pdfUrl);
    loadingTask = task;
    const newPdfDoc = await task.promise;

    if (currentVersion !== loadVersion) {
      await newPdfDoc.destroy();
      return;
    }

    loadingTask = null;
    pdfDoc = newPdfDoc;
    const labels = await newPdfDoc.getPageLabels().catch(() => null);
    if (currentVersion !== loadVersion) return;

    metadataPageLabels = labels;
    totalPages.value = pdfDoc.numPages;

    await nextTick();

    if (currentVersion !== loadVersion) return;

    await renderAllPages(currentVersion, scale.value);
    if (currentVersion === loadVersion) {
      searchReady.value = true;
      emit("page-labels", resolvePageLabels(totalPages.value, metadataPageLabels, footerCandidates));
      footerCandidates.clear();
    }
  } catch (e) {
    if (currentVersion === loadVersion) {
      console.error("PDF load error:", e);
    }
  } finally {
    if (currentVersion === loadVersion) {
      loadingPdf.value = false;
    }
  }
}

async function renderAllPages(version: number, renderScale: number) {
  if (!pdfDoc) return;

  for (let i = 1; i <= totalPages.value; i++) {
    if (version !== loadVersion) return;

    await renderPage(i, version, renderScale);
  }
}

async function renderPage(pageNum: number, version: number, renderScale: number) {
  if (version !== loadVersion) return;
  if (!pdfDoc) return;

  const canvas = canvasRefs.value.get(pageNum);
  if (!canvas) return;

  const page = await pdfDoc.getPage(pageNum);

  if (version !== loadVersion) return;

  const viewport = page.getViewport({ scale: renderScale });

  canvas.width = viewport.width;
  canvas.height = viewport.height;
  pageSizes.value.set(pageNum, { w: viewport.width, h: viewport.height });

  const wrapper = pageRefs.value.get(pageNum);
  if (wrapper) wrapper.style.width = `${viewport.width}px`;

  await page.render({ canvasContext: canvas.getContext("2d")!, viewport })
    .promise;

  if (version !== loadVersion) return;

  await extractCharRects(page, viewport, pageNum, version);
}

function detectBulletSeparators(chars: BaseCharRect[]): number[] {
  const BULLET_CHARS = ["\x84", "•", "▪", "◦", "‣"];

  const bullets = chars.filter((c) => BULLET_CHARS.includes(c.char));

  const separators: number[] = [];

  for (const bullet of bullets) {
    const bulletLeft = bullet.x;
    const bulletRight = bullet.x + bullet.w;

    const leftChars = chars.filter((c) => c.x + c.w <= bulletLeft);

    const rightChars = chars.filter((c) => c.x >= bulletRight);

    if (leftChars.length === 0 || rightChars.length === 0) {
      continue;
    }

    const nearestLeft = Math.max(...leftChars.map((c) => c.x + c.w));

    const nearestRight = Math.min(...rightChars.map((c) => c.x));

    if (nearestLeft < bulletLeft && bulletRight < nearestRight) {
      // IMPORTANT:
      // separator di kiri bullet supaya bullet
      // masuk ke kolom kanan
      separators.push(bulletLeft);
    }
  }

  return separators;
}

function detectColumns(chars: BaseCharRect[]): ColumnInfo[] {
  if (chars.length === 0) {
    return [{ id: 0, left: 0, right: Infinity }];
  }

  // Ambil semua posisi x tengah
  const centers = chars.map((c) => c.x + c.w / 2).sort((a, b) => a - b);

  if (centers.length < 20) {
    return [{ id: 0, left: 0, right: Infinity }];
  }

  // =========================================================
  // 1. HISTOGRAM HORIZONTAL
  // =========================================================

  const BIN_SIZE = 20;
  const minX = Math.min(...centers);
  const maxX = Math.max(...centers);

  const bins: {
    start: number;
    end: number;
    count: number;
  }[] = [];

  for (let x = minX; x <= maxX; x += BIN_SIZE) {
    bins.push({
      start: x,
      end: x + BIN_SIZE,
      count: 0,
    });
  }

  for (const cx of centers) {
    const idx = Math.floor((cx - minX) / BIN_SIZE);

    if (bins[idx]) {
      bins[idx].count++;
    }
  }

  const maxCount = Math.max(...bins.map((b) => b.count));

  const GAP_THRESHOLD = maxCount * 0.08;

  const histogramSeparators: number[] = [];

  let gapStart: number | null = null;

  for (const bin of bins) {
    if (bin.count <= GAP_THRESHOLD) {
      if (gapStart === null) {
        gapStart = bin.start;
      }
    } else {
      if (gapStart !== null) {
        histogramSeparators.push((gapStart + bin.start) / 2);

        gapStart = null;
      }
    }
  }

  // =========================================================
  // 2. BULLET-AWARE SEPARATOR
  // =========================================================

  const rawBulletSeparators = detectBulletSeparators(chars);

  const bulletSeparators: number[] = [];

  for (const sep of rawBulletSeparators) {
    const exists = bulletSeparators.some(
      (existing) => Math.abs(existing - sep) < 5,
    );

    if (!exists) {
      bulletSeparators.push(sep);
    }
  }

  // console.log("HISTOGRAM SEPARATORS:", histogramSeparators);

  // console.log("BULLET SEPARATORS:", bulletSeparators);

  // =========================================================
  // 3. GABUNGKAN SEPARATOR
  // =========================================================

  const allSeparators = [...histogramSeparators, ...bulletSeparators]
    .sort((a, b) => a - b)
    .filter(
      (sep, index, arr) => index === 0 || Math.abs(sep - arr[index - 1]) > 10,
    );

  if (allSeparators.length === 0) {
    return [
      {
        id: 0,
        left: minX - 50,
        right: maxX + 50,
      },
    ];
  }

  // =========================================================
  // 4. BUILD COLUMNS
  // =========================================================

  const columns: ColumnInfo[] = [];

  let left = minX - 50;

  allSeparators.forEach((sep, idx) => {
    columns.push({
      id: idx,
      left,
      right: sep,
    });

    left = sep;
  });

  columns.push({
    id: allSeparators.length,
    left,
    right: maxX + 50,
  });

  // console.log("DETECTED COLUMNS:", columns);

  return columns;
}

/**
 * Extract ONE rect per CHARACTER from PDF text content.
 *
 * PDF.js TextItem gives us:
 *   transform = [scaleX, skewY, skewX, scaleY, originX, originY]  (PDF user space)
 *   width     = total width of the entire string in PDF units
 *   height    = ascent height in PDF units
 *
 * We distribute the total pixel width across each character proportionally
 * by its character width relative to the total string length.
 * For better accuracy we use `fontName` + canvas measureText when possible.
 */

async function extractCharRects(
  page: pdfjsLib.PDFPageProxy,
  viewport: pdfjsLib.PageViewport,
  pageNum: number,
  version: number,
) {
  const content = await page.getTextContent();
  if (version !== loadVersion) return;

  if (!searchReady.value && !metadataPageLabels?.[pageNum - 1]?.trim()) {
    const footer = readFooterCandidate(content.items, viewport);
    if (footer) footerCandidates.set(pageNum, footer);
  }

  const tempChars: BaseCharRect[] = [];

  const measurer = document.createElement("canvas").getContext("2d")!;
  let spaceBeforeItem = false;

  for (const raw of content.items) {
    if (!("str" in raw)) continue;
    const ti: TextItem = raw;

    if (!ti.str.trim()) {
      if (ti.str.length) spaceBeforeItem = true;
      continue;
    }

    const tx = ti.transform;

    const pdfX = tx[4];
    const pdfY = tx[5];

    const [cxLeft, cyBaseline] = viewport.convertToViewportPoint(pdfX, pdfY);

    const [cxRight] = viewport.convertToViewportPoint(pdfX + ti.width, pdfY);

    const [, cyTop] = viewport.convertToViewportPoint(pdfX, pdfY + ti.height);

    const itemX = Math.min(cxLeft, cxRight);
    const itemY = Math.min(cyTop, cyBaseline);

    const itemW = Math.abs(cxRight - cxLeft);

    const itemH = Math.abs(cyBaseline - cyTop);

    if (itemW <= 0 || itemH <= 0) continue;

    measurer.font = `${itemH}px sans-serif`;

    const str = ti.str;

    const cumWidths = [0];

    for (let i = 0; i < str.length; i++) {
      const cw = measurer.measureText(str[i]).width;

      cumWidths.push(cumWidths[i] + cw);
    }

    const measuredTotal = cumWidths[str.length];

    const scale2canvas =
      measuredTotal > 0 ? itemW / measuredTotal : itemW / str.length;

    for (let i = 0; i < str.length; i++) {
      const charX = itemX + cumWidths[i] * scale2canvas;

      const charW = (cumWidths[i + 1] - cumWidths[i]) * scale2canvas;

      if (charW <= 0) continue;

      tempChars.push({
        char: str[i],
        x: charX,
        y: itemY,
        w: charW,
        h: itemH,
        spaceBefore: spaceBeforeItem,
      });
      spaceBeforeItem = false;
    }
  }

  const bulletSeparators = detectBulletSeparators(tempChars);

  const lines = groupCharsIntoLines(tempChars, bulletSeparators);

  const columns = detectColumns(tempChars);

  pageColumns.set(pageNum, columns);

  for (const line of lines) {
    line.type = isFullWidthLine(line, columns) ? "full-width" : "column";
  }

  const charLineMap = new Map<
    BaseCharRect,
    {
      lineId: number;
      lineType: "column" | "full-width";
    }
  >();

  for (const line of lines) {
    for (const ch of line.chars) {
      charLineMap.set(ch, {
        lineId: line.id,
        lineType: line.type ?? "column",
      });
    }
  }

  // console.log(`\n========== PAGE ${pageNum} BLOCK DEBUG ==========`);

  // const blocks = groupLinesIntoBlocks(lines, columns);

  // blocks.forEach((block, index) => {
  //   console.log(`BLOCK ${index}`);

  //   console.table(
  //     block.map((line) => ({
  //       id: line.id,
  //       type: line.type,
  //       top: Math.round(line.top),
  //       bottom: Math.round(line.bottom),
  //       left: Math.round(line.left),
  //       right: Math.round(line.right),
  //       text: line.chars.map((c) => c.char).join(""),
  //     })),
  //   );
  // });

  // console.log(`\n========== PAGE ${pageNum} (LINE DEBUG) ==========`);
  // console.table(
  //   lines.map((line) => ({
  //     id: line.id,
  //     type: line.type,
  //     top: Math.round(line.top),
  //     bottom: Math.round(line.bottom),
  //     left: Math.round(line.left),
  //     right: Math.round(line.right),
  //     width: Math.round(line.right - line.left),
  //     text: line.chars.map((c) => c.char).join(""),
  //   })),
  // );

  // console.log("BULLET SEPARATORS FOR LINE GROUPING:", bulletSeparators);

  // console.log("========== AFTER BULLET SPLIT ==========");

  // console.table(
  //   lines.map((line) => ({
  //     id: line.id,
  //     top: Math.round(line.top),
  //     bottom: Math.round(line.bottom),
  //     left: Math.round(line.left),
  //     right: Math.round(line.right),
  //     width: Math.round(line.right - line.left),
  //     text: line.chars.map((c) => c.char).join(""),
  //   })),
  // );

  const chars: CharRect[] = tempChars.map((ch) => {
    const center = ch.x + ch.w / 2;

    const col =
      columns.find((c) => center >= c.left && center <= c.right) ?? columns[0];

    const meta = charLineMap.get(ch);

    return {
      ...ch,
      columnId: col.id,
      lineId: meta?.lineId ?? -1,
      lineType: meta?.lineType ?? "column",
    };
  });

  const enrichedLines: TextLine[] = lines.map((line) => {
    const enrichedChars = chars.filter((ch) => ch.lineId === line.id);

    return {
      ...line,
      chars: enrichedChars,
    };
  });

  pageLineGroups.set(pageNum, enrichedLines);

  // console.log("========== ENRICHED LINE DEBUG ==========");

  // const debugColumnLine = enrichedLines.find((line) => line.id === 23);

  // if (debugColumnLine) {
  //   console.log({
  //     lineId: debugColumnLine.id,
  //     type: debugColumnLine.type,
  //     text: debugColumnLine.chars.map((c) => c.char).join(""),
  //     columnIds: [...new Set(debugColumnLine.chars.map((c) => c.columnId))],
  //   });

  //   console.table(
  //     debugColumnLine.chars.slice(0, 10).map((c) => ({
  //       char: c.char,
  //       x: Math.round(c.x),
  //       columnId: c.columnId,
  //       lineId: c.lineId,
  //       lineType: c.lineType,
  //     })),
  //   );
  // }

  pageCharRects.set(pageNum, chars);
  if (!searchReady.value) indexSearchPage(pageNum, chars, viewport);
}

function findColumnByX(pageNum: number, x: number): number {
  const columns = pageColumns.get(pageNum);

  if (!columns?.length) {
    return 0;
  }

  const col = columns.find((c) => x >= c.left && x <= c.right);

  return col?.id ?? 0;
}

// ─── Zoom ─────────────────────────────────────────────────────────────
function zoomIn() {
  if (loadingPdf.value) return;
  scale.value = Math.min(scale.value + 0.25, 3);
}

function zoomOut() {
  if (loadingPdf.value) return;
  scale.value = Math.max(scale.value - 0.25, 0.5);
}

function zoomReset() {
  if (loadingPdf.value) return;
  scale.value = 1.2;
}

let zoomRender = Promise.resolve();

watch(scale, (renderScale) => {
  const version = loadVersion;
  zoomRender = zoomRender
    .then(async () => {
      if (version !== loadVersion || renderScale !== scale.value) return;
      await renderAllPages(version, renderScale);
      await nextTick();
      if (version === loadVersion && renderScale === scale.value) {
        scrollToSearchResult();
      }
    })
    .catch((error) => {
      if (version === loadVersion) console.error("PDF zoom error:", error);
    });
});

// ─── Canvas pixel position ────────────────────────────────────────────
function getCanvasPos(e: MouseEvent, pageNum: number) {
  const canvas = canvasRefs.value.get(pageNum);
  if (!canvas) return null;
  const rect = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) * (canvas.width / rect.width),
    y: (e.clientY - rect.top) * (canvas.height / rect.height),
  };
}

// ─── Area drag state ──────────────────────────────────────────────────
const areaDrag = reactive({
  active: false,
  pageNum: 0,
  startX: 0,
  startY: 0,
  curX: 0,
  curY: 0,
});

const areaDragStyle = computed(() => {
  if (!areaDrag.active) return {};
  const s = pageSizes.value.get(areaDrag.pageNum);
  if (!s) return {};
  const x = Math.min(areaDrag.startX, areaDrag.curX);
  const y = Math.min(areaDrag.startY, areaDrag.curY);
  const w = Math.abs(areaDrag.curX - areaDrag.startX);
  const h = Math.abs(areaDrag.curY - areaDrag.startY);
  return {
    left: (x / s.w) * 100 + "%",
    top: (y / s.h) * 100 + "%",
    width: (w / s.w) * 100 + "%",
    height: (h / s.h) * 100 + "%",
  };
});

// ─── Highlight drag state ─────────────────────────────────────────────
const hlDrag = reactive({
  active: false,
  pageNum: 0,
  startX: 0,
  startY: 0,
  rects: [] as Array<{ x: number; y: number; width: number; height: number }>,
  selectedText: "",
});

// ─── Form state ───────────────────────────────────────────────────────
const showForm = ref(false);
const pendingArea = ref<SelectionRect | null>(null);
const pendingHighlight = ref<HighlightRange | null>(null);
const formAnchor = ref({ x: 0, y: 0, w: 0, h: 0 });

// ─── Mouse handlers ───────────────────────────────────────────────────
function onMouseDown(e: MouseEvent, pageNum: number) {
  if (showForm.value || e.button !== 0) return;
  const pos = getCanvasPos(e, pageNum);
  if (!pos) return;

  if (mode.value === "area") {
    Object.assign(areaDrag, {
      active: true,
      pageNum,
      startX: pos.x,
      startY: pos.y,
      curX: pos.x,
      curY: pos.y,
    });
    e.preventDefault();
  } else {
    Object.assign(hlDrag, {
      active: true,
      pageNum,
      startX: pos.x,
      startY: pos.y,
      rects: [],
      selectedText: "",
    });
    e.preventDefault();
  }
}

function onMouseMove(e: MouseEvent, pageNum: number) {
  if (mode.value === "area") {
    if (!areaDrag.active || areaDrag.pageNum !== pageNum) return;
    const pos = getCanvasPos(e, pageNum);
    if (pos) {
      areaDrag.curX = pos.x;
      areaDrag.curY = pos.y;
    }
  } else {
    if (!hlDrag.active || hlDrag.pageNum !== pageNum) return;
    const pos = getCanvasPos(e, pageNum);
    if (!pos) return;
    const result = hitTestCharRange(
      pageNum,
      hlDrag.startX,
      hlDrag.startY,
      pos.x,
      pos.y,
    );
    hlDrag.rects = result.rects;
    hlDrag.selectedText = result.text;

    // console.log("========== LIVE DRAG ==========");
    // console.log({
    //   text: result.text,
    //   rectCount: result.rects.length,
    //   rects: result.rects,
    // });
  }
}

function onMouseUp(e: MouseEvent, pageNum: number) {
  if (mode.value === "area") {
    if (!areaDrag.active || areaDrag.pageNum !== pageNum) return;
    areaDrag.active = false;

    const pos = getCanvasPos(e, pageNum);
    if (!pos) return;
    const s = pageSizes.value.get(pageNum);
    if (!s) return;

    const rawW = Math.abs(pos.x - areaDrag.startX);
    const rawH = Math.abs(pos.y - areaDrag.startY);
    if (rawW < 8 || rawH < 8) return;

    const x = Math.min(areaDrag.startX, pos.x);
    const y = Math.min(areaDrag.startY, pos.y);
    pendingArea.value = {
      pageNumber: pageNum,
      x: (x / s.w) * 100,
      y: (y / s.h) * 100,
      width: (rawW / s.w) * 100,
      height: (rawH / s.h) * 100,
    };
    pendingHighlight.value = null;

    const canvas = canvasRefs.value.get(pageNum)!;
    const cr = canvas.getBoundingClientRect();
    formAnchor.value = {
      x: cr.left + x / (canvas.width / cr.width),
      y: cr.top + y / (canvas.height / cr.height),
      w: rawW,
      h: rawH,
    };
    showForm.value = true;
  } else {
    if (!hlDrag.active || hlDrag.pageNum !== pageNum) return;
    hlDrag.active = false;

    const pos = getCanvasPos(e, pageNum);
    if (!pos) return;

    const result = hitTestCharRange(
      pageNum,
      hlDrag.startX,
      hlDrag.startY,
      pos.x,
      pos.y,
    );
    if (!result.text || result.rects.length === 0) {
      hlDrag.rects = [];
      return;
    }

    const s = pageSizes.value.get(pageNum)!;
    const allX = result.rects.flatMap((r) => [r.x, r.x + r.width]);
    const allY = result.rects.flatMap((r) => [r.y, r.y + r.height]);

    pendingHighlight.value = {
      pageNumber: pageNum,
      selectedText: result.text,
      x: Math.min(...allX),
      y: Math.min(...allY),
      width: Math.max(...allX) - Math.min(...allX),
      height: Math.max(...allY) - Math.min(...allY),
      rects: result.rects,
      domRange: new Range(), // unused in v6 approach
    };

    // console.log("========== FINAL PENDING HIGHLIGHT ==========");

    // console.log({
    //   selectedText: pendingHighlight.value.selectedText,
    //   rects: pendingHighlight.value.rects,
    //   rectCount: pendingHighlight.value.rects.length,
    // });

    pendingArea.value = null;

    // Form anchor: first rect in viewport coords
    const first = result.rects[0];
    const canvas = canvasRefs.value.get(pageNum)!;
    const cr = canvas.getBoundingClientRect();
    const scX = cr.width / canvas.width;
    const scY = cr.height / canvas.height;
    formAnchor.value = {
      x: cr.left + (first.x / 100) * s.w * scX,
      y: cr.top + (first.y / 100) * s.h * scY,
      w: (first.width / 100) * s.w * scX,
      h: (first.height / 100) * s.h * scY,
    };

    if (props.status === "FINISHED") return;
    showForm.value = true;
  }
}

// ─── Core: hit-test per CHARACTER ────────────────────────────────────
/**
 * Given drag from (x1,y1) → (x2,y2) in canvas-pixel space,
 * find all CHARACTER rects that fall within the selection band.
 *
 * Selection rules (mirrors browser text selection):
 *   - Single line : chars whose midX is between startX and endX
 *   - First line  : chars whose midX >= startX
 *   - Last line   : chars whose midX <= endX
 *   - Middle lines: all chars
 *
 * Result rects are merged per line (one rect per line, from first
 * selected char to last selected char) — exactly like real highlight.
 */
type SelectionHitRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

type HitTestResult = {
  rects: SelectionHitRect[];
  text: string;
};

function emptySelection(): {
  rects: Array<{
    x: number;
    y: number;
    width: number;
    height: number;
  }>;
  text: string;
} {
  return {
    rects: [],
    text: "",
  };
}

function normalizeDrag(x1: number, y1: number, x2: number, y2: number) {
  return {
    startY: Math.min(y1, y2),
    endY: Math.max(y1, y2),

    startX: y1 <= y2 ? x1 : x2,
    endX: y1 <= y2 ? x2 : x1,
  };
}

function findHitLines(
  pageLines: TextLine[],
  startY: number,
  endY: number,
  snap: number = 3,
): TextLine[] {
  const hitLines = pageLines.filter((line) => {
    const top = line.top - snap;
    const bottom = line.bottom + snap;

    return bottom >= startY && top <= endY;
  });

  // console.log("🔥 HIT LINES COUNT DEBUG", {
  //   hitLineCount: hitLines.length,
  //   startY,
  //   endY,
  //   snap,
  // });

  // console.table(
  //   hitLines.map((line) => ({
  //     id: line.id,
  //     type: line.type,
  //     top: Math.round(line.top),
  //     bottom: Math.round(line.bottom),
  //     expandedTop: Math.round(line.top - snap),
  //     expandedBottom: Math.round(line.bottom + snap),
  //     left: Math.round(line.left),
  //     right: Math.round(line.right),
  //     text: line.chars.map((c) => c.char).join(""),
  //   })),
  // );

  return hitLines;
}

function filterEffectiveLines(
  hitLines: TextLine[],
  activeColumn: number,
): TextLine[] {
  return hitLines.filter((line) => {
    if (line.type !== "column") return true;

    return line.chars.some((ch) => ch.columnId === activeColumn);
  });
}

function getCandidateChars(line: TextLine, activeColumn: number): CharRect[] {
  if (line.type !== "column") {
    return line.chars;
  }

  return line.chars.filter((ch) => ch.columnId === activeColumn);
}

function isCharSelected(
  char: CharRect,
  startX: number,
  endX: number,
  isSingle: boolean,
  isFirst: boolean,
  isLast: boolean,
  hitLines: TextLine[],
  candidateChars: CharRect[],
  line: TextLine,
  lineIdx: number,
  activeColumn: number,
): boolean {
  const midX = char.x + char.w / 2;

  const selLeft = Math.min(startX, endX);
  const selRight = Math.max(startX, endX);

  // console.log("SELECTION MODE", {
  //   isSingle,
  //   isFirst,
  //   isLast,
  //   hitLineCount: hitLines.length,
  //   startX: Math.round(startX),
  //   endX: Math.round(endX),
  //   selLeft: Math.round(selLeft),
  //   selRight: Math.round(selRight),
  //   candidateChars: candidateChars.length,
  // });

  // console.log("🔥 FINAL CANDIDATE CHECK", {
  //   lineId: line.id,
  //   lineIdx,
  //   isFirst,
  //   isLast,
  //   isSingle,
  //   activeColumn,
  //   candidateCount: candidateChars.length,
  //   candidateText: candidateChars.map((c) => c.char).join(""),
  // });

  // console.log("========== BEFORE CHAR FILTER ==========");

  // console.log({
  //   lineId: line.id,
  //   lineType: line.type,
  //   candidateChars: candidateChars.length,
  //   startX,
  //   endX,
  //   selLeft,
  //   selRight,
  // });

  if (isSingle) {
    return midX >= selLeft && midX <= selRight;
  }

  if (isFirst) {
    return midX >= startX;
  }

  if (isLast) {
    return midX <= endX;
  }

  return true;
}

function buildSelectionRect(
  chars: CharRect[],
  pageWidth: number,
  pageHeight: number,
): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  const lineLeft = Math.min(...chars.map((c) => c.x));
  const lineRight = Math.max(...chars.map((c) => c.x + c.w));

  const lineTop = Math.min(...chars.map((c) => c.y));

  const lineBottom = Math.max(...chars.map((c) => c.y + c.h));

  return {
    x: (lineLeft / pageWidth) * 100,
    y: (lineTop / pageHeight) * 100,
    width: ((lineRight - lineLeft) / pageWidth) * 100,
    height: ((lineBottom - lineTop) / pageHeight) * 100,
  };
}

function hitTestCharRange(
  pageNum: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): HitTestResult {
  const DRAG_THRESHOLD = 3;

  // const dragDistance = Math.sqrt(Math.pow(x2 - x1, 2) + Math.pow(y2 - y1, 2));
  const dragDistance = Math.hypot(x2 - x1, y2 - y1);

  // Click biasa → jangan lakukan text selection
  if (dragDistance < DRAG_THRESHOLD) {
    return emptySelection();
  }

  const allChars = pageCharRects.get(pageNum);

  if (!allChars?.length) {
    return emptySelection();
  }

  const s = pageSizes.value.get(pageNum);

  if (!s) {
    return emptySelection();
  }

  const pageLines = pageLineGroups.get(pageNum);

  if (!pageLines?.length) {
    return emptySelection();
  }

  // ------------------------------------------------------------
  // Normalize drag direction
  // ------------------------------------------------------------

  const { startX, endX, startY, endY } = normalizeDrag(x1, y1, x2, y2);

  // console.log("========== DRAG COORDINATE DEBUG ==========");

  // console.table({
  //   x1,
  //   y1,
  //   x2,
  //   y2,
  //   startX,
  //   endX,
  //   startY,
  //   endY,
  //   dragWidth: Math.abs(endX - startX),
  //   dragHeight: Math.abs(endY - startY),
  // });

  const activeColumn = findColumnByX(pageNum, startX);

  // console.log("🔥 ACTIVE COLUMN DEBUG", {
  //   startX: Math.round(startX),
  //   endX: Math.round(endX),
  //   startY: Math.round(startY),
  //   endY: Math.round(endY),
  //   activeColumn,
  // });

  // console.log("🔥 ALL COLUMNS");

  // console.table(
  //   (pageColumns.get(pageNum) ?? []).map((col) => ({
  //     id: col.id,
  //     left: Math.round(col.left),
  //     right: Math.round(col.right),
  //     width: Math.round(col.right - col.left),
  //   })),
  // );

  // ------------------------------------------------------------
  // Find lines intersecting drag vertically
  // ------------------------------------------------------------

  const hitLines = findHitLines(pageLines, startY, endY);

  // console.log("🔥🔥 HIT LINES DETAIL 🔥🔥");

  // console.table(
  //   hitLines.map((line, index) => ({
  //     index,
  //     id: line.id,
  //     type: line.type,

  //     top: Math.round(line.top),
  //     bottom: Math.round(line.bottom),

  //     left: Math.round(line.left),
  //     right: Math.round(line.right),

  //     charCount: line.chars.length,

  //     columnIds: [...new Set(line.chars.map((ch) => ch.columnId))],

  //     text: line.chars.map((ch) => ch.char).join(""),
  //   })),
  // );

  // console.log("========== HIT TEST DEBUG ==========");

  // console.log({
  //   pageNum,
  //   startX: Math.round(startX),
  //   startY: Math.round(startY),
  //   endX: Math.round(endX),
  //   endY: Math.round(endY),
  // });

  // console.table(
  //   hitLines.map((line) => ({
  //     id: line.id,
  //     type: line.type,
  //     top: Math.round(line.top),
  //     bottom: Math.round(line.bottom),
  //     left: Math.round(line.left),
  //     right: Math.round(line.right),
  //     text: line.chars.map((c) => c.char).join(""),
  //   })),
  // );

  if (hitLines.length === 0) {
    return emptySelection();
  }

  // ------------------------------------------------------------
  // Result
  // ------------------------------------------------------------

  const resultRects: SelectionHitRect[] = [];

  const quoteLines: HighlightQuoteLine[] = [];

  // ------------------------------------------------------------
  // Process each hit line
  // ------------------------------------------------------------

  const effectiveLines = filterEffectiveLines(hitLines, activeColumn);

  // console.log("🔥 EFFECTIVE LINES", {
  //   activeColumn,
  //   hitLineCount: hitLines.length,
  //   effectiveLineCount: effectiveLines.length,
  // });

  // console.table(
  //   effectiveLines.map((line) => ({
  //     id: line.id,
  //     type: line.type,
  //     candidateCount:
  //       line.type === "column"
  //         ? line.chars.filter((ch) => ch.columnId === activeColumn).length
  //         : line.chars.length,
  //     text: line.chars
  //       .filter((ch) =>
  //         line.type === "column" ? ch.columnId === activeColumn : true,
  //       )
  //       .map((c) => c.char)
  //       .join(""),
  //   })),
  // );

  effectiveLines.forEach((line, lineIdx) => {
    const isFirst = lineIdx === 0;
    const isLast = lineIdx === effectiveLines.length - 1;
    const isSingle = effectiveLines.length === 1;

    // console.log("🔥 EFFECTIVE LINE STATE", {
    //   lineIdx,
    //   lineId: line.id,
    //   effectiveLineCount: effectiveLines.length,
    //   isFirst,
    //   isLast,
    //   isSingle,
    // });

    // console.log("🔥🔥 LINE SELECTION STATE 🔥🔥", {
    //   lineIdx,
    //   lineId: line.id,
    //   text: line.chars.map((c) => c.char).join(""),
    //   isFirst,
    //   isLast,
    //   isSingle,
    //   startX: Math.round(startX),
    //   endX: Math.round(endX),
    //   startY: Math.round(startY),
    //   endY: Math.round(endY),
    // });

    // ----------------------------------------------------------
    // IMPORTANT:
    //
    // full-width line:
    //   → use ALL chars from the line
    //
    // column line:
    //   → only use chars from active column
    // ----------------------------------------------------------

    // console.log("PROCESS LINE", {
    //   lineId: line.id,
    //   lineType: line.type,
    //   text: line.chars.map((c) => c.char).join(""),
    //   startX: Math.round(startX),
    //   endX: Math.round(endX),
    // });

    // console.table(
    //   line.chars.map((ch) => ({
    //     char: ch.char,
    //     x: Math.round(ch.x),
    //     right: Math.round(ch.x + ch.w),
    //     midX: Math.round(ch.x + ch.w / 2),
    //     columnId: ch.columnId,
    //     lineId: ch.lineId,
    //     lineType: ch.lineType,
    //   })),
    // );

    const candidateChars = getCandidateChars(line, activeColumn);

    // if (line.type === "column") {
    //   console.log("COLUMN LINE FILTER", {
    //     lineId: line.id,
    //     activeColumn,
    //     totalChars: line.chars.length,
    //     columnIds: [...new Set(line.chars.map((ch) => ch.columnId))],
    //   });

    //   console.log("🔥 COLUMN CHARACTER POSITION DEBUG", {
    //     lineId: line.id,
    //     activeColumn,
    //     startX: Math.round(startX),
    //     endX: Math.round(endX),
    //   });

    //   console.table(
    //     line.chars.map((ch) => ({
    //       char: ch.char,
    //       x: Math.round(ch.x),
    //       right: Math.round(ch.x + ch.w),
    //       midX: Math.round(ch.x + ch.w / 2),
    //       columnId: ch.columnId,
    //     })),
    //   );

    //   console.log("AFTER COLUMN FILTER", {
    //     lineId: line.id,
    //     activeColumn,
    //     candidateChars: candidateChars.length,
    //     text: candidateChars.map((c) => c.char).join(""),
    //   });

    //   console.log("🔥 CANDIDATE COLUMN DETAIL", {
    //     lineId: line.id,
    //     activeColumn,
    //     candidateCount: candidateChars.length,
    //     candidateColumnIds: [
    //       ...new Set(candidateChars.map((ch) => ch.columnId)),
    //     ],
    //     text: candidateChars.map((ch) => ch.char).join(""),
    //   });
    // }

    // ----------------------------------------------------------
    // Filter chars horizontally
    // ----------------------------------------------------------

    // ============================================================
    // FILTER CHARACTER
    // ============================================================

    const selected: CharRect[] = candidateChars.filter((ch) =>
      isCharSelected(
        ch,
        startX,
        endX,
        isSingle,
        isFirst,
        isLast,
        hitLines,
        candidateChars,
        line,
        lineIdx,
        activeColumn,
      ),
    );

    // console.log("========== AFTER CHAR FILTER ==========");

    // console.log({
    //   candidateCount: candidateChars.length,
    //   selectedCount: selected.length,
    //   selectedText: selected.map((c) => c.char).join(""),
    // });

    // console.table(
    //   selected.map((c) => ({
    //     char: c.char,
    //     x: Math.round(c.x),
    //     right: Math.round(c.x + c.w),
    //     midX: Math.round(c.x + c.w / 2),
    //   })),
    // );

    if (selected.length === 0) {
      return;
    }

    // ----------------------------------------------------------
    // Build selection rectangle
    // ----------------------------------------------------------

    resultRects.push(buildSelectionRect(selected, s.w, s.h));

    quoteLines.push({
      chars: selected,
      rowId: line.rowId,
      columnId: line.type === "full-width" ? null : activeColumn,
      top: line.top,
      bottom: line.bottom,
      left: line.left,
    });
  });

  // console.log("========== HIT TEST RESULT ==========");

  // console.log({
  //   rectCount: resultRects.length,
  //   text: formatHighlightQuote(quoteLines),
  // });

  // console.table(
  //   resultRects.map((r, i) => ({
  //     index: i,
  //     x: Number(r.x.toFixed(2)),
  //     y: Number(r.y.toFixed(2)),
  //     width: Number(r.width.toFixed(2)),
  //     height: Number(r.height.toFixed(2)),
  //   })),
  // );

  // console.log("========== HIT TEST FINAL ==========");
  // console.log({
  //   text: formatHighlightQuote(quoteLines),
  //   rectCount: resultRects.length,
  //   resultRects,
  // });

  return {
    rects: resultRects,
    text: formatHighlightQuote(quoteLines),
  };
}

// ─── Form handlers ────────────────────────────────────────────────────
async function handleFormSave(text: string) {
  // let comment: PdfComment;
  let payload: CreateCommentPayloadDTO;

  if (pendingHighlight.value) {
    const h = pendingHighlight.value;

    payload = {
      documentId: props.documentId,
      pageNumber: h.pageNumber,
      type: "highlight" as AnnotationType,
      x: h.x,
      y: h.y,
      width: h.width,
      height: h.height,
      text,
      selectedText: h.selectedText,
      highlightRects: h.rects,
    };
  } else if (pendingArea.value) {
    const d = pendingArea.value;

    payload = {
      documentId: props.documentId,
      pageNumber: d.pageNumber,
      type: "area" as AnnotationType,
      x: d.x,
      y: d.y,
      width: d.width,
      height: d.height,
      text,
    };
  } else return;

  hlDrag.rects = [];

  const comment = await store.createComment(payload);

  store.setActiveComment(comment.id);

  showForm.value = false;
  pendingArea.value = null;
  pendingHighlight.value = null;
}

function handleFormCancel() {
  hlDrag.rects = [];
  showForm.value = false;
  pendingArea.value = null;
  pendingHighlight.value = null;
}

function cancelAll() {
  areaDrag.active = false;
  hlDrag.active = false;
  hlDrag.rects = [];
  showForm.value = false;
  pendingArea.value = null;
  pendingHighlight.value = null;
}

function handleAnnotationClick(id: string) {
  store.setActiveComment(store.activeCommentId === id ? null : id);
}

function scrollToComment(id: string) {
  const c = store.comments.find((c) => c.id === id);
  if (!c) return;

  const pageEl = pageRefs.value.get(c.pageNumber);
  const scrollEl = scrollContainer.value;
  if (!pageEl || !scrollEl) return;

  const pageSize = pageSizes.value.get(c.pageNumber);
  if (!pageSize) {
    // fallback kalau page belum kerender
    pageEl.scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }

  // hitung posisi Y anotasi di dalam halaman (dalam px)
  // c.y adalah persentase dari atas halaman
  const annotY = (c.y / 100) * pageSize.h;

  // posisi halaman relatif terhadap scroll container
  const containerRect = scrollEl.getBoundingClientRect();
  const pageRect = pageEl.getBoundingClientRect();
  const pageTopRelative = pageRect.top - containerRect.top + scrollEl.scrollTop;

  // target scroll: posisi anotasi di dalam halaman + sedikit padding atas
  const PADDING = 80;
  const targetY = pageTopRelative + annotY - PADDING;

  scrollEl.scrollTo({ top: targetY, behavior: "smooth" });
}

function globalMouseUp() {
  if (areaDrag.active) areaDrag.active = false;
  if (hlDrag.active) hlDrag.active = false;
}

function handleScrollToComment(e: Event) {
  const event = e as CustomEvent<{ id: string }>;

  scrollToComment(event.detail.id);
}

onMounted(() => {
  window.addEventListener("mouseup", globalMouseUp);
  window.addEventListener("scroll-to-comment", handleScrollToComment);
  void loadPdf();
});

onUnmounted(async () => {
  window.removeEventListener("mouseup", globalMouseUp);
  window.removeEventListener("scroll-to-comment", handleScrollToComment);

  loadVersion++;

  await destroyPdf();
});

watch([() => props.pdfUrl, () => props.documentId], loadPdf);
</script>

<template>
  <div class="pdf-viewer-wrapper">
    <!-- Toolbar -->
    <div class="toolbar" @keydown.esc="handleSearchEscape">
      <ZoomControls
        :scale="scale"
        @zoom-in="zoomIn"
        @zoom-out="zoomOut"
        @zoom-reset="zoomReset"
      />

      <button
        ref="searchButton"
        type="button"
        class="pdf-search-button"
        :disabled="!searchReady"
        :aria-expanded="searchOpen"
        @click="searchOpen ? closeSearch() : openSearch()"
      >
        <i class="pi pi-search" aria-hidden="true" />
        Cari dalam PDF
      </button>

      <div
        v-if="searchOpen"
        ref="searchPanel"
        class="pdf-search-panel"
        role="search"
      >
        <input
          ref="searchInput"
          v-model="searchQuery"
          type="text"
          aria-label="Cari dalam PDF"
          placeholder="Kata atau frasa"
          autocomplete="off"
          @keydown="handleSearchKey"
        />
        <button
          type="button"
          aria-label="Hasil sebelumnya"
          title="Hasil sebelumnya (Shift+Enter)"
          :disabled="!searchCount"
          @click="moveSearchResult(-1)"
        >
          <i class="pi pi-chevron-up" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Hasil berikutnya"
          title="Hasil berikutnya (Enter)"
          :disabled="!searchCount"
          @click="moveSearchResult(1)"
        >
          <i class="pi pi-chevron-down" aria-hidden="true" />
        </button>
        <button type="button" aria-label="Tutup pencarian" @click="closeSearch()">
          <i class="pi pi-times" aria-hidden="true" />
        </button>
        <span class="pdf-search-status" role="status">{{ searchMessage }}</span>
      </div>

      <div v-if="status !== 'FINISHED'" class="mode-toggle">
        <button
          class="mode-btn"
          :class="{ active: mode === 'area' }"
          @click="setMode('area')"
        >
          <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
          >
            <rect x="3" y="3" width="18" height="18" rx="2" />
          </svg>
          Area
        </button>
        <button
          class="mode-btn"
          :class="{ active: mode === 'highlight' }"
          @click="setMode('highlight')"
        >
          <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path
              d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"
            />
            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
          </svg>
          Highlight
        </button>
      </div>

      <span v-if="status !== 'FINISHED'" class="toolbar-hint">
        {{
          mode === "area"
            ? "Drag untuk menandai area"
            : "Drag teks untuk highlight"
        }}
      </span>
    </div>

    <!-- PDF scroll area -->
    <div
      ref="scrollContainer"
      class="pdf-scroll"
      :class="{ 'search-open': searchOpen }"
    >
      <div v-if="loadingPdf" class="pdf-loading">
        <div class="spinner" />
        <p>Merender PDF…</p>
      </div>

      <div v-show="!loadingPdf" class="pdf-pages">
        <div
          v-for="pageNum in totalPages"
          :key="pageNum"
          :ref="(el) => setPageRef(el, pageNum)"
          class="pdf-page-wrapper"
        >
          <!-- 1. Canvas -->
          <canvas :ref="(el) => setCanvasRef(el, pageNum)" class="pdf-canvas" />

          <div
            v-if="searchResults.byPage.has(pageNum)"
            class="pdf-search-layer highlight-layer"
            :style="layerSize(pageNum)"
            aria-hidden="true"
          >
            <template
              v-for="match in searchResults.byPage.get(pageNum)"
              :key="match.index"
            >
              <div
                v-for="(rect, index) in match.rects"
                :key="index"
                class="pdf-search-match"
                :class="{ active: match.index === activeSearchIndex }"
                :style="pctStyle(rect)"
              />
            </template>
          </div>

          <!-- 2. Saved highlight rects -->
          <div class="highlight-layer" :style="layerSize(pageNum)">
            <template
              v-for="comment in highlightCommentsForPage(pageNum)"
              :key="comment.id"
            >
              <!-- Render tiap rect highlight -->
              <div
                v-for="(rect, ri) in comment.highlightRects || []"
                :key="ri"
                class="hl-rect"
                :class="{ active: store.activeCommentId === comment.id }"
                :style="pctStyle(rect)"
                @click.stop="handleAnnotationClick(comment.id)"
              />
              <!-- Active highlight: underline glow (tidak ganggu teks) + pin kecil -->
              <template v-if="store.activeCommentId === comment.id">
                <!-- Underline glow di bawah tiap baris — tidak menutupi teks -->
                <div
                  v-for="(rect, gi) in comment.highlightRects || []"
                  :key="'ul-' + gi"
                  class="hl-underline"
                  :style="{
                    left: rect.x + '%',
                    top: rect.y + rect.height + '%',
                    width: rect.width + '%',
                  }"
                />
                <!-- Pin kecil di ujung kiri baris pertama -->
                <div
                  v-if="
                    comment.highlightRects && comment.highlightRects.length > 0
                  "
                  class="hl-pin"
                  :style="{
                    left: comment.highlightRects[0].x + '%',
                    top: comment.highlightRects[0].y + '%',
                  }"
                >
                  <span class="hl-pin-line" />
                  <span class="hl-pin-dot" />
                  <span class="hl-pin-ripple" />
                  <span class="hl-pin-ripple hl-pin-ripple--2" />
                </div>
              </template>
            </template>
          </div>

          <!-- 3. Live highlight preview while dragging -->
          <div class="highlight-layer" :style="layerSize(pageNum)">
            <template v-if="hlDrag.pageNum === pageNum && hlDrag.rects.length">
              <div
                v-for="(rect, ri) in hlDrag.rects"
                :key="ri"
                class="hl-rect preview"
                :style="pctStyle(rect)"
              />
            </template>
          </div>

          <!-- 4. Unified interaction overlay -->
          <div
            class="interact-overlay"
            :style="layerSize(pageNum)"
            :class="{
              'mode-area': mode === 'area',
              'mode-highlight': mode === 'highlight',
            }"
            @mousedown="(e) => onMouseDown(e, pageNum)"
            @mousemove="(e) => onMouseMove(e, pageNum)"
            @mouseup="(e) => onMouseUp(e, pageNum)"
          >
            <!-- Area annotations -->
            <div
              v-for="comment in areaCommentsForPage(pageNum)"
              :key="comment.id"
              class="annotation-box"
              :class="{ active: store.activeCommentId === comment.id }"
              :style="pctStyle(comment)"
              @mousedown.stop
              @click.stop="handleAnnotationClick(comment.id)"
            >
              <!-- Active area: animated corner brackets + marching dashes -->
              <template v-if="store.activeCommentId === comment.id">
                <div class="area-active-overlay">
                  <!-- Marching dashed border -->
                  <div class="area-march" />
                  <!-- Corner brackets -->
                  <span class="corner corner--tl" />
                  <span class="corner corner--tr" />
                  <span class="corner corner--bl" />
                  <span class="corner corner--br" />
                  <!-- Scan line sweep -->
                  <div class="area-scan" />
                </div>
              </template>
            </div>

            <!-- Click targets for saved highlights -->
            <div
              v-for="comment in highlightCommentsForPage(pageNum)"
              :key="'hlt-' + comment.id"
              class="hl-click-target"
              :style="pctStyle(comment)"
              @mousedown.stop
              @click.stop="handleAnnotationClick(comment.id)"
            />

            <!-- Area drag selection rect -->
            <div
              v-if="areaDrag.active && areaDrag.pageNum === pageNum"
              class="selection-rect"
              :style="areaDragStyle"
            />
          </div>
        </div>
      </div>
    </div>

    <!-- Comment form -->
    <CommentForm
      :visible="showForm"
      :page-number="
        pendingHighlight?.pageNumber ?? pendingArea?.pageNumber ?? 1
      "
      :anchor-x="formAnchor.x"
      :anchor-y="formAnchor.y"
      :anchor-width="formAnchor.w"
      :anchor-height="formAnchor.h"
      :selected-text="pendingHighlight?.selectedText"
      @save="handleFormSave"
      @cancel="handleFormCancel"
    />
  </div>
</template>

<style scoped>
.pdf-viewer-wrapper {
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  position: relative;
  background: #e8e4de;
  background-image: radial-gradient(
    circle at 1px 1px,
    rgba(0, 0, 0, 0.04) 1px,
    transparent 0
  );
  background-size: 24px 24px;
}

/* Toolbar */
.toolbar {
  position: absolute;
  top: 14px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 100;
  display: flex;
  align-items: center;
  gap: 10px;
  max-width: calc(100% - 24px);
  white-space: nowrap;
}
.pdf-search-button,
.pdf-search-panel {
  background: var(--color-surface);
  color: var(--color-text);
  border: 1px solid var(--color-border);
  border-radius: 8px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
  font-size: 12px;
}
.pdf-search-button {
  height: 34px;
  padding: 0 10px;
  cursor: pointer;
}
.pdf-search-button i {
  margin-right: 4px;
}
.pdf-search-panel {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  width: min(100%, 320px);
  display: grid;
  grid-template-columns: minmax(0, 1fr) repeat(3, 28px);
  align-items: center;
  gap: 4px;
  padding: 6px;
}
.pdf-search-panel input {
  min-width: 0;
  padding: 5px 7px;
  border: 1px solid var(--color-border);
  border-radius: 4px;
}
.pdf-search-panel button {
  height: 28px;
  border-radius: 4px;
  cursor: pointer;
}
.pdf-search-panel button:hover:not(:disabled) {
  background: var(--color-bg);
}
.pdf-search-button:disabled,
.pdf-search-panel button:disabled {
  opacity: 0.45;
  cursor: default;
}
.pdf-search-status {
  grid-column: 1 / -1;
  white-space: normal;
  color: var(--color-text-muted);
}
.pdf-search-status:empty {
  display: none;
}
@media (max-width: 850px) {
  .toolbar-hint {
    display: none;
  }
}
@media (max-width: 480px) {
  .toolbar {
    justify-content: center;
    flex-wrap: wrap;
    gap: 4px;
  }
}
.mode-toggle {
  display: flex;
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: 8px;
  overflow: hidden;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
}
.mode-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 12px;
  height: 32px;
  border: none;
  background: transparent;
  font-size: 12px;
  /* font-family: "DM Sans", sans-serif; */
  font-weight: 500;
  color: var(--color-text-muted);
  cursor: pointer;
  transition: all 0.15s;
  white-space: nowrap;
}
.mode-btn:first-child {
  border-right: 1px solid var(--color-border);
}
.mode-btn:hover {
  background: var(--color-bg);
  color: var(--color-text);
}
.mode-btn.active {
  background: var(--color-text);
  color: white;
}
.toolbar-hint {
  font-size: 11px;
  color: var(--color-text-muted);
  background: rgba(255, 255, 255, 0.85);
  backdrop-filter: blur(8px);
  border: 1px solid var(--color-border);
  border-radius: 99px;
  padding: 5px 12px;
  white-space: nowrap;
  pointer-events: none;
}

/* Scroll */
.pdf-scroll {
  flex: 1;
  overflow-y: auto;
  overflow-x: auto;
  padding: 64px 24px 40px;
}
.pdf-scroll.search-open {
  padding-top: 132px;
}
@media (max-width: 480px) {
  .pdf-scroll {
    padding-top: 96px;
  }
  .pdf-scroll.search-open {
    padding-top: 168px;
  }
}
.pdf-loading {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 100%;
  gap: 16px;
  color: var(--color-text-muted);
  font-size: 13px;
}
.spinner {
  width: 32px;
  height: 32px;
  border: 2px solid var(--color-border);
  border-top-color: var(--color-accent);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
.pdf-pages {
  width: max-content;
  min-width: 100%;
  margin: 0 auto;

  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 20px;
}

/* Page */
.pdf-page-wrapper {
  position: relative;
  box-shadow:
    0 4px 24px rgba(0, 0, 0, 0.18),
    0 1px 4px rgba(0, 0, 0, 0.1);
  border-radius: 2px;
  background: white;
}
.pdf-canvas {
  display: block;
}

/* Layers */
.highlight-layer,
.interact-overlay {
  position: absolute;
  top: 0;
  left: 0;
}

/* Highlight rects */
.highlight-layer {
  pointer-events: none;
  z-index: 1;
}
.highlight-layer.pdf-search-layer {
  z-index: 0;
}
.pdf-search-match {
  position: absolute;
  background: rgba(52, 211, 153, 0.3);
}
.pdf-search-match.active {
  background: rgba(45, 212, 191, 0.52);
  outline: 1px solid #0f766e;
}
.hl-rect {
  position: absolute;
  background: rgba(250, 204, 21, 0.45);
  border-radius: 1px;
  pointer-events: auto;
  cursor: pointer;
  mix-blend-mode: multiply;
  transition: background 0.12s;
}
.hl-rect:hover {
  background: rgba(250, 204, 21, 0.7);
}
.hl-rect.active {
  background: rgba(37, 99, 235, 0.3);
}
.hl-rect.preview {
  pointer-events: none;
  background: rgba(250, 204, 21, 0.5);
}

/* ════════════════════════════════════════════════════════════════════
   ACTIVE ANNOTATION EFFECTS
   ════════════════════════════════════════════════════════════════════

   HIGHLIGHT ACTIVE:
   - Animated golden→blue glow wash across each highlighted line
   - Pin marker (vertical line + pulsing dot) anchored at start of text
   - Two expanding ripple rings from the pin dot

   AREA ACTIVE:
   - Marching-ants dashed border that animates around the box
   - Animated corner bracket corners that "lock on"
   - Horizontal scan line that sweeps top→bottom once
   ════════════════════════════════════════════════════════════════════ */

/* ── Highlight active: underline glow di BAWAH teks (tidak ganggu baca) */
.hl-underline {
  position: absolute;
  height: 2px;
  transform: translateY(3px); /* dorong ke bawah agar tidak overlap teks */
  pointer-events: none;
  border-radius: 2px;
  background: linear-gradient(90deg, #ef4444, #dc2626, #ef4444);
  background-size: 200% 100%;
  animation: ul-travel 1.8s linear infinite;
  box-shadow: 0 1px 6px rgba(239, 68, 68, 0.7);
}

@keyframes ul-travel {
  0% {
    background-position: 0% 0;
  }
  100% {
    background-position: 200% 0;
  }
}

/* ── Highlight pin marker ─────────────────────────────────────────── */
.hl-pin {
  position: absolute;
  transform: translateY(-100%);
  pointer-events: none;
  z-index: 12;
  display: flex;
  flex-direction: column;
  align-items: center;
  animation: pin-drop 0.35s cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
}

@keyframes pin-drop {
  0% {
    transform: translateY(-200%) scaleY(0.5);
    opacity: 0;
  }
  100% {
    transform: translateY(-100%) scaleY(1);
    opacity: 1;
  }
}

.hl-pin-line {
  display: block;
  width: 2px;
  height: 14px;
  background: linear-gradient(to bottom, transparent, #2563eb);
  border-radius: 1px;
}

.hl-pin-dot {
  display: block;
  width: 8px;
  height: 8px;
  background: #2563eb;
  border-radius: 50%;
  box-shadow:
    0 0 0 2px white,
    0 0 10px rgba(37, 99, 235, 0.6);
  flex-shrink: 0;
}

.hl-pin-ripple {
  position: absolute;
  bottom: 0;
  left: 50%;
  transform: translateX(-50%) scale(0);
  width: 20px;
  height: 20px;
  border: 1.5px solid rgba(37, 99, 235, 0.7);
  border-radius: 50%;
  animation: pin-ripple 1.8s ease-out infinite;
}

.hl-pin-ripple--2 {
  width: 32px;
  height: 32px;
  animation-delay: 0.5s;
  border-color: rgba(37, 99, 235, 0.4);
}

@keyframes pin-ripple {
  0% {
    transform: translateX(-50%) scale(0);
    opacity: 1;
  }
  80% {
    transform: translateX(-50%) scale(1);
    opacity: 0;
  }
  100% {
    transform: translateX(-50%) scale(1.1);
    opacity: 0;
  }
}

/* ── Area active overlay ──────────────────────────────────────────── */
.area-active-overlay {
  position: absolute;
  inset: 0;
  pointer-events: none;
  border-radius: 3px;
  overflow: hidden;
}

/* Marching ants — animated dashed border */
.area-march {
  position: absolute;
  inset: -1px;
  border-radius: 4px;
  border: 2px dashed #2563eb;
  animation: march 0.6s linear infinite;
  background: rgba(37, 99, 235, 0.06);
}

@keyframes march {
  to {
    stroke-dashoffset: -20;
  }
}

/* We simulate marching via background-position trick */
.area-march {
  border: none;
  background:
    repeating-linear-gradient(
        0deg,
        #2563eb 0,
        #2563eb 6px,
        transparent 6px,
        transparent 12px
      )
      left / 2px 100% no-repeat,
    repeating-linear-gradient(
        0deg,
        #2563eb 0,
        #2563eb 6px,
        transparent 6px,
        transparent 12px
      )
      right / 2px 100% no-repeat,
    repeating-linear-gradient(
        90deg,
        #2563eb 0,
        #2563eb 6px,
        transparent 6px,
        transparent 12px
      )
      top / 100% 2px no-repeat,
    repeating-linear-gradient(
        90deg,
        #2563eb 0,
        #2563eb 6px,
        transparent 6px,
        transparent 12px
      )
      bottom / 100% 2px no-repeat,
    rgba(37, 99, 235, 0.07);
  animation: march-bg 0.5s linear infinite;
}

@keyframes march-bg {
  from {
    background-position:
      left 0 top 0,
      right 0 top 0,
      top 0 left 0,
      bottom 0 left 0,
      0 0;
  }
  to {
    background-position:
      left 0 top 12px,
      right 0 top -12px,
      top 0 left 12px,
      bottom 0 left -12px,
      0 0;
  }
}

/* Corner brackets — lock-on effect */
.corner {
  position: absolute;
  width: 10px;
  height: 10px;
  border-color: #2563eb;
  border-style: solid;
  animation: corner-in 0.3s cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
}

.corner--tl {
  top: -1px;
  left: -1px;
  border-width: 2px 0 0 2px;
  transform-origin: top left;
}
.corner--tr {
  top: -1px;
  right: -1px;
  border-width: 2px 2px 0 0;
  transform-origin: top right;
}
.corner--bl {
  bottom: -1px;
  left: -1px;
  border-width: 0 0 2px 2px;
  transform-origin: bottom left;
}
.corner--br {
  bottom: -1px;
  right: -1px;
  border-width: 0 2px 2px 0;
  transform-origin: bottom right;
}

@keyframes corner-in {
  0% {
    transform: scale(0);
    opacity: 0;
  }
  100% {
    transform: scale(1);
    opacity: 1;
  }
}

/* Scan line — sweeps once from top to bottom */
.area-scan {
  position: absolute;
  left: 0;
  right: 0;
  height: 2px;
  background: linear-gradient(
    90deg,
    transparent,
    rgba(37, 99, 235, 0.7),
    transparent
  );
  top: 0;
  animation: scan-sweep 1.2s ease-in-out forwards;
  box-shadow: 0 0 8px rgba(37, 99, 235, 0.5);
}

@keyframes scan-sweep {
  0% {
    top: 0%;
    opacity: 0;
  }
  10% {
    opacity: 1;
  }
  90% {
    opacity: 1;
  }
  100% {
    top: 100%;
    opacity: 0;
  }
}

/* Interact overlay */
.interact-overlay {
  z-index: 2;
  pointer-events: auto;
}
.interact-overlay.mode-area {
  cursor: crosshair;
}
.interact-overlay.mode-highlight {
  cursor: text;
}

/* Area annotations */
.annotation-box {
  position: absolute;
  cursor: pointer;
  pointer-events: auto;
  border: 1.5px solid var(--color-annotation-border);
  background: var(--color-annotation);
  border-radius: 3px;
  transition:
    background 0.15s,
    box-shadow 0.15s;
}
.annotation-box:hover {
  background: rgba(251, 191, 36, 0.5);
  box-shadow: 0 0 0 2px rgba(245, 158, 11, 0.3);
}
.annotation-box.active {
  border-color: var(--color-annotation-active-border);
  background: var(--color-annotation-active);
  box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.25);
}
/* ann-num dihapus — diganti pulse animation */

/* Highlight click targets */
.hl-click-target {
  position: absolute;
  pointer-events: auto;
  cursor: pointer;
}

/* Area drag rect */
.selection-rect {
  position: absolute;
  pointer-events: none;
  border: 2px dashed var(--color-selection-border);
  background: var(--color-selection);
  border-radius: 3px;
}
</style>
