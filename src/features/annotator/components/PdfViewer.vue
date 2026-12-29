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
} from "../utils/highlightQuote";
import { buildHighlightRows, selectHighlightFragments } from "../utils/highlightSelection";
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
const pageDimensions = reactive(new Map<number, { w: number; h: number }>());
const estimatedPageSize = ref({ w: 595, h: 842 });
const renderedScales = reactive(new Map<number, number>());
const failedPages = reactive(new Set<number>());
const pageLabels = ref<(string | null)[]>([]);
const indexedPages = new Set<number>();
const visiblePages = new Set<number>();
let pageObserver: IntersectionObserver | null = null;
let renderLoop: Promise<void> | null = null;
let activeRender: { page: number; task: pdfjsLib.RenderTask } | null = null;
let priorityPage: number | null = null;
let pendingCommentId: string | null = null;

function pageReady(pageNum: number) {
  return renderedScales.get(pageNum) === scale.value;
}

function pageStyle(pageNum: number) {
  const size = pageDimensions.get(pageNum) ?? estimatedPageSize.value;
  return { width: size.w * scale.value + "px", height: size.h * scale.value + "px" };
}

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

const pageHighlightRows = new Map<number, ReturnType<typeof buildHighlightRows<CharRect>>>();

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

  for (const [pageNum, page] of [...searchPages].sort(([a], [b]) => a - b)) {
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
  pendingCommentId = null;
  if (!pageReady(match.pageNum)) requestPageRender(match.pageNum);
}

watch(searchTerm, () => {
  activeSearchIndex.value = 0;
});
watch([searchResults, activeSearchIndex], scrollToSearchResult, { flush: "post" });

function setCanvasRef(el: unknown, p: number) {
  if (el instanceof HTMLCanvasElement) canvasRefs.value.set(p, el);
}
function setPageRef(el: unknown, p: number) {
  if (!(el instanceof HTMLElement) || pageRefs.value.get(p) === el) return;
  pageRefs.value.set(p, el);
  pageObserver?.observe(el);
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
  activeRender?.task.cancel();
  pageObserver?.disconnect();
  pageObserver = null;

  // Bersihkan state
  canvasRefs.value.clear();
  pageRefs.value.clear();
  pageSizes.value.clear();
  pageDimensions.clear();
  renderedScales.clear();
  failedPages.clear();
  pageLabels.value = [];
  indexedPages.clear();
  visiblePages.clear();
  priorityPage = null;
  pendingCommentId = null;
  cancelAll();

  pageHighlightRows.clear();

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
    const [firstPage, labels] = await Promise.all([
      newPdfDoc.getPage(1),
      newPdfDoc.getPageLabels().catch(() => null),
    ]);
    if (currentVersion !== loadVersion) return;

    metadataPageLabels = labels;
    const { width, height } = firstPage.getViewport({ scale: 1 });
    estimatedPageSize.value = { w: width, h: height };
    pageObserver = new IntersectionObserver((entries) => {
      if (currentVersion !== loadVersion) return;
      for (const entry of entries) {
        const pageNum = Number((entry.target as HTMLElement).dataset.pdfPage);
        if (entry.isIntersecting) visiblePages.add(pageNum);
        else visiblePages.delete(pageNum);
      }
    }, { root: scrollContainer.value, rootMargin: "240px 0px" });
    priorityPage = 1;
    totalPages.value = pdfDoc.numPages;
    emitPageLabels();
    loadingPdf.value = false;

    await nextTick();

    if (currentVersion === loadVersion) {
      if (pendingCommentId) scrollToComment(pendingCommentId);
      requestPageRender();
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

function emitPageLabels() {
  pageLabels.value = resolvePageLabels(totalPages.value, metadataPageLabels, footerCandidates);
  emit("page-labels", pageLabels.value);
}

function nextRenderPage() {
  const pending = (page: number) => !pageReady(page) && !failedPages.has(page);
  if (priorityPage !== null && pending(priorityPage)) return priorityPage;
  for (const page of visiblePages) {
    if (pending(page)) return page;
  }
  for (let page = 1; page <= totalPages.value; page++) {
    if (pending(page)) return page;
  }
  return null;
}

function requestPageRender(page?: number) {
  if (page !== undefined) {
    priorityPage = page;
    if (activeRender && activeRender.page !== page && !pageReady(page)) {
      activeRender.task.cancel();
    }
  }
  if (renderLoop || !pdfDoc || loadingPdf.value || nextRenderPage() === null) return;

  const version = loadVersion;
  renderLoop = drainRenderQueue(version).finally(() => {
    renderLoop = null;
    requestPageRender();
  });
}

function retryPage(page: number) {
  failedPages.delete(page);
  requestPageRender(page);
}

async function drainRenderQueue(version: number) {
  while (version === loadVersion) {
    const page = nextRenderPage();
    if (page === null) return;
    const renderScale = scale.value;
    try {
      await renderPage(page, version, renderScale);
    } catch (error) {
      if (version === loadVersion && renderScale === scale.value &&
          !(error instanceof pdfjsLib.RenderingCancelledException)) {
        failedPages.add(page);
        console.error("PDF page render error:", page, error);
      }
    }
    // Give pending pointer input and viewport updates a turn between pages.
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
}

async function renderPage(pageNum: number, version: number, renderScale: number) {
  if (version !== loadVersion) return;
  if (!pdfDoc) return;

  const canvas = canvasRefs.value.get(pageNum);
  if (!canvas) throw new Error("Missing PDF page canvas");

  const page = await pdfDoc.getPage(pageNum);

  if (version !== loadVersion || renderScale !== scale.value) return;

  const viewport = page.getViewport({ scale: renderScale });
  const wrapper = pageRefs.value.get(pageNum);
  const container = scrollContainer.value;
  const before = wrapper?.getBoundingClientRect();
  const firstSize = !pageDimensions.has(pageNum);
  const isAboveViewport = firstSize && before && container &&
    before.bottom <= container.getBoundingClientRect().top;
  if (firstSize) {
    pageDimensions.set(pageNum, { w: viewport.width / renderScale, h: viewport.height / renderScale });
  }

  canvas.width = viewport.width;
  canvas.height = viewport.height;
  pageSizes.value.set(pageNum, { w: viewport.width, h: viewport.height });

  if (isAboveViewport) {
    await nextTick();
    if (version !== loadVersion || renderScale !== scale.value) return;
    container.scrollTop += viewport.height - before.height;
  }

  const task = page.render({ canvasContext: canvas.getContext("2d")!, viewport });
  activeRender = { page: pageNum, task };
  try {
    await task.promise;
  } finally {
    if (activeRender?.task === task) activeRender = null;
  }

  if (version !== loadVersion || renderScale !== scale.value) return;
  await extractCharRects(page, viewport, pageNum, version);
  if (version !== loadVersion || renderScale !== scale.value) return;

  renderedScales.set(pageNum, renderScale);
  if (pendingCommentId) {
    const comment = store.comments.find((item) => item.id === pendingCommentId);
    if (comment?.pageNumber === pageNum && store.activeCommentId === comment.id) {
      scrollToComment(comment.id);
    }
  }
}

function detectBulletSeparators(chars: BaseCharRect[]): number[] {
  const BULLET_CHARS = ["\x84", "•", "▪", "◦", "‣", "✓", "✔"];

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
  if (version !== loadVersion || viewport.scale !== scale.value) return;

  const needsIndex = !indexedPages.has(pageNum);
  if (needsIndex && !metadataPageLabels?.[pageNum - 1]?.trim()) {
    const footer = readFooterCandidate(content.items, viewport);
    if (footer) footerCandidates.set(pageNum, footer);
  }

  const tempChars: BaseCharRect[] = [];
  const textRuns: { text: string; x: number; y: number; w: number; h: number; start: number; end: number }[] = [];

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

    // Some PDFs expose the check mark as "9" in a dingbat font.
    const font = ti.str.trim() === "9" && page.commonObjs.has(ti.fontName)
      ? page.commonObjs.get(ti.fontName)
      : null;
    const str = font && /wingdings|dingbats|webdings/i.test(font.name ?? "")
      ? ti.str.replace("9", "✓")
      : ti.str;

    const cumWidths = [0];

    for (let i = 0; i < str.length; i++) {
      const cw = measurer.measureText(str[i]).width;

      cumWidths.push(cumWidths[i] + cw);
    }

    const measuredTotal = cumWidths[str.length];

    const scale2canvas =
      measuredTotal > 0 ? itemW / measuredTotal : itemW / str.length;

    const start = tempChars.length;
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
    textRuns.push({ text: str, x: itemX, y: itemY, w: itemW, h: itemH, start, end: tempChars.length });
  }

  // Some PDFs carry a wide heading text run over the body text. A real
  // heading on its own row does not overlap the prose glyphs.
  const overlappingHeadingChars = new Set<number>();
  const proseRuns = textRuns.filter((run) => /\p{Ll}{2}/u.test(run.text));
  for (const heading of textRuns) {
    if (heading.w < viewport.width * 0.25 || /\p{Ll}/u.test(heading.text) ||
        (heading.text.match(/\p{Lu}/gu)?.length ?? 0) < 12) continue;
    let overlapWidth = 0;
    for (const prose of proseRuns) {
      const overlapHeight = Math.min(heading.y + heading.h, prose.y + prose.h) - Math.max(heading.y, prose.y);
      if (overlapHeight < Math.min(heading.h, prose.h) * 0.6) continue;
      overlapWidth += Math.max(0, Math.min(heading.x + heading.w, prose.x + prose.w) - Math.max(heading.x, prose.x));
    }
    if (overlapWidth < heading.h * 4) continue;
    for (let index = heading.start; index < heading.end; index++) overlappingHeadingChars.add(index);
  }
  const highlightChars = tempChars.filter((_, index) => !overlappingHeadingChars.has(index));
  const bulletSeparators = detectBulletSeparators(highlightChars);

  const lines = groupCharsIntoLines(highlightChars, bulletSeparators);

  const columns = detectColumns(tempChars);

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

  pageHighlightRows.set(pageNum, buildHighlightRows(enrichedLines, viewport.width));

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

  if (needsIndex) {
    indexSearchPage(pageNum, chars, viewport);
    indexedPages.add(pageNum);
    if (footerCandidates.has(pageNum)) emitPageLabels();
    searchReady.value = indexedPages.size === totalPages.value;
  }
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

watch(scale, async (renderScale) => {
  const version = loadVersion;
  const container = scrollContainer.value;
  if (!container || loadingPdf.value) return;

  const viewportTop = container.getBoundingClientRect().top;
  const anchor = [...pageRefs.value.entries()].find(([, page]) =>
    page.getBoundingClientRect().bottom > viewportTop,
  );
  const before = anchor?.[1].getBoundingClientRect();
  const offset = before ? (viewportTop - before.top) / before.height : 0;
  activeRender?.task.cancel();
  failedPages.clear();
  globalMouseUp();
  if (!showForm.value) hlDrag.rects = [];

  await nextTick();
  if (version !== loadVersion || renderScale !== scale.value) return;
  if (anchor) {
    const bounds = anchor[1].getBoundingClientRect();
    container.scrollTop += bounds.top - viewportTop + bounds.height * offset;
  }
  if (pendingCommentId) scrollToComment(pendingCommentId);
  else if (searchResults.value.all[activeSearchIndex.value]) scrollToSearchResult();
  else requestPageRender(anchor?.[0]);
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

function openAddNote(selection: SelectionRect) {
  const canvas = canvasRefs.value.get(selection.pageNumber);
  if (!canvas) return;
  const bounds = canvas.getBoundingClientRect();
  formAnchor.value = {
    x: bounds.left + (selection.x / 100) * bounds.width,
    y: bounds.top + (selection.y / 100) * bounds.height,
    w: (selection.width / 100) * bounds.width,
    h: (selection.height / 100) * bounds.height,
  };
  showForm.value = true;
}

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
    openAddNote(pendingArea.value);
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
    if (props.status === "FINISHED") return;
    openAddNote(pendingHighlight.value);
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

function buildSelectionRect(
  chars: readonly CharRect[],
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
  const size = pageSizes.value.get(pageNum);
  const rows = pageHighlightRows.get(pageNum);
  if (!size || !rows || Math.hypot(x2 - x1, y2 - y1) < 3) {
    return { rects: [], text: "" };
  }

  const selected = selectHighlightFragments(rows, x1, y1, x2, y2);
  return {
    rects: selected.map(({ chars }) => buildSelectionRect(chars, size.w, size.h)),
    text: formatHighlightQuote(selected),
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
  const c = store.comments.find((c) => c.id === id && c.documentId === props.documentId);
  if (!c) return;

  const pageEl = pageRefs.value.get(c.pageNumber);
  const scrollEl = scrollContainer.value;
  if (!pageEl || !scrollEl) {
    pendingCommentId = id;
    return;
  }

  const pageRect = pageEl.getBoundingClientRect();
  const containerRect = scrollEl.getBoundingClientRect();
  const pageTop = pageRect.top - containerRect.top + scrollEl.scrollTop;
  if (!pageReady(c.pageNumber)) {
    pendingCommentId = id;
    scrollEl.scrollTo({ top: pageTop - 80 });
    retryPage(c.pageNumber);
    return;
  }

  const behavior = pendingCommentId ? "instant" : "smooth";
  pendingCommentId = null;
  scrollEl.scrollTo({ top: pageTop + (c.y / 100) * pageRect.height - 80, behavior });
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
    <Teleport defer to="#annotator-toolbar">
      <div class="toolbar" role="group" aria-label="Toolbar Annotator" @keydown.esc="handleSearchEscape">
        <ZoomControls
          :scale="scale"
          @zoom-in="zoomIn"
          @zoom-out="zoomOut"
          @zoom-reset="zoomReset"
        />

        <div class="pdf-search-anchor">
          <button
            ref="searchButton"
            type="button"
            class="pdf-search-button"
            :disabled="!searchReady"
            :title="searchReady ? 'Cari dalam PDF' : 'Menyiapkan pencarian seluruh PDF'"
            aria-label="Cari dalam PDF"
            :aria-expanded="searchOpen"
            @click="searchOpen ? closeSearch() : openSearch()"
          >
            <i class="pi pi-search" aria-hidden="true" />
            <span>Cari dalam PDF</span>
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
    </Teleport>

    <!-- PDF scroll area -->
    <div
      ref="scrollContainer"
      class="pdf-scroll"
      :class="{ 'search-open': searchOpen }"
    >
      <div v-if="loadingPdf" class="pdf-loading">
        <div class="spinner" />
        <p>Membuka PDF…</p>
      </div>

      <div v-show="!loadingPdf" class="pdf-pages">
        <div
          v-for="pageNum in totalPages"
          :key="pageNum"
          :ref="(el) => setPageRef(el, pageNum)"
          :data-pdf-page="pageNum"
          :style="pageStyle(pageNum)"
          :aria-busy="!pageReady(pageNum) && !failedPages.has(pageNum)"
          class="pdf-page-wrapper"
        >
          <!-- 1. Canvas -->
          <canvas
            v-show="pageReady(pageNum)"
            :ref="(el) => setCanvasRef(el, pageNum)"
            class="pdf-canvas"
          />
          <div v-if="!pageReady(pageNum)" class="pdf-page-placeholder">
            <template v-if="failedPages.has(pageNum)">
              Halaman {{ pageLabels[pageNum - 1] ?? pageNum }} gagal dimuat.
              <button type="button" class="pdf-page-retry" @click="retryPage(pageNum)">
                Coba lagi
              </button>
            </template>
            <span v-else>Memuat halaman {{ pageLabels[pageNum - 1] ?? pageNum }}…</span>
          </div>

          <div
            v-if="pageReady(pageNum) && searchResults.byPage.has(pageNum)"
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
          <div v-if="pageReady(pageNum)" class="highlight-layer" :style="layerSize(pageNum)">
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
          <div v-if="pageReady(pageNum)" class="highlight-layer" :style="layerSize(pageNum)">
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
            v-if="pageReady(pageNum)"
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
            <div
              v-else-if="showForm && pendingArea?.pageNumber === pageNum"
              class="selection-rect"
              :style="pctStyle(pendingArea)"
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
  min-width: 0;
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
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  max-width: 100%;
  white-space: nowrap;
}
.pdf-search-anchor {
  position: relative;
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
  display: flex;
  align-items: center;
  gap: 4px;
  height: 34px;
  padding: 0 10px;
  cursor: pointer;
}
.pdf-search-panel {
  position: absolute;
  z-index: 1;
  top: calc(100% + 8px);
  left: 0;
  width: min(320px, calc(100vw - 32px));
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
@media (max-width: 1050px) {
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
  .pdf-search-anchor {
    position: static;
  }
  .pdf-search-button {
    width: 34px;
    justify-content: center;
  }
  .pdf-search-button span {
    display: none;
  }
  .pdf-search-panel {
    left: 50%;
    transform: translateX(-50%);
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
@media (max-width: 480px) {
  .mode-btn {
    padding: 0 8px;
  }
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
  overflow-anchor: none;
  flex: 1;
  overflow-y: auto;
  overflow-x: auto;
  padding: 20px 24px 40px;
}
.pdf-scroll.search-open {
  padding-top: 76px;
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
.pdf-page-placeholder {
  position: sticky;
  top: 64px;
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 8px;
  min-height: 56px;
  color: var(--color-text-muted);
  font-size: 13px;
}
.pdf-page-retry {
  cursor: pointer;
  text-decoration: underline;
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
