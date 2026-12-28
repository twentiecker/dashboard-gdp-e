<script setup lang="ts">
import { ref, computed, watch, nextTick } from "vue";
import CommentItem from "./CommentItem.vue";
import CommentForm from "./CommentForm.vue";
import { useCommentStore } from "../stores/comment.store.js";
import type { ReviewStatus } from "../types/comment/common.ts";
import type { PdfComment } from "../types/comment/comment.js";

const props = defineProps<{
  documentId: string;
  isMember: boolean;
  pageLabels: readonly (string | null)[];
}>();
const store = useCommentStore();

function formatPageLabel(page: number) {
  const label = props.pageLabels[page - 1];
  return label ? `Hal. ${label}` : `PDF ${page}`;
}

const filterTabs: Array<{ key: ReviewStatus | "all"; label: string }> = [
  { key: "all", label: "All" },
  { key: "new", label: "New" },
  { key: "pending", label: "Pending" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Rejected" },
];

const currentFilterLabel = computed(
  () => filterTabs.find((t) => t.key === store.filterStatus)?.label ?? "",
);

// set halaman yang sedang terbuka, default semua tertutup
const openPages = ref<Set<number>>(new Set());

function isOpen(page: number) {
  return openPages.value.has(page);
}

function togglePage(page: number) {
  const s = new Set(openPages.value);
  s.has(page) ? s.delete(page) : s.add(page);
  openPages.value = s;
}

// kalau ada komentar aktif di group ini, tandai headernya
function groupHasActive(group: { page: number; items: { id: string }[] }) {
  return group.items.some((c) => c.id === store.activeCommentId);
}

// auto-buka halaman yang berisi komentar aktif saat user klik dari PDF
// watch(
//   () => store.activeCommentId,
//   (id) => {
//     if (!id) return;
//     const comment = store.comments.find((c) => c.id === id);
//     if (!comment) return;
//     const s = new Set(openPages.value);
//     s.add(comment.pageNumber);
//     openPages.value = s;
//   },
// );

watch(
  () => store.activeCommentId,
  async (id) => {
    if (!id) return;

    const comment = store.comments.find((c) => c.id === id);
    if (!comment) return;

    const s = new Set(openPages.value);
    s.add(comment.pageNumber);
    openPages.value = s;

    await nextTick();

    const activeCard = document.querySelector(
      ".comment-item.active",
    ) as HTMLElement | null;

    activeCard?.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
  },
);

// toast
const toast = ref({
  show: false,
  message: "",
  type: "success" as "success" | "deleted" | "status" | "error",
});
let toastTimer: ReturnType<typeof setTimeout> | null = null;

function showToast(message: string, type: typeof toast.value.type) {
  if (toastTimer) clearTimeout(toastTimer);
  toast.value = { show: true, message, type };
  toastTimer = setTimeout(() => {
    toast.value.show = false;
  }, 2200);
}

function handleCommentClick(id: string) {
  store.setActiveComment(id);
  window.dispatchEvent(
    new CustomEvent("scroll-to-comment", { detail: { id } }),
  );
}

async function handleDelete(id: string) {
  try {
    await store.deleteComment(id);
    showToast("Komentar dihapus", "deleted");
  } catch (error) {
    console.error(error);
  }
}

const showEditForm = ref(false);
const editingComment = ref<PdfComment | null>(null);

const editAnchor = ref({
  x: 0,
  y: 0,
  w: 0,
  h: 0,
});

function handleEdit(comment: PdfComment, rect: DOMRect) {
  editingComment.value = comment;

  editAnchor.value = {
    x: rect.left,
    y: rect.top,
    w: rect.width,
    h: rect.height,
  };

  showEditForm.value = true;
}

async function handleEditSave(text: string) {
  try {
    if (!editingComment.value) return;
    await store.updateComment(editingComment.value.id, text);
  } catch (error) {
    console.error(error);
  }

  showEditForm.value = false;
  editingComment.value = null;
}

// async function handleEdit(id: string, text: string) {
//   await store.updateComment(id, text);
//   showToast("Komentar berhasil diperbarui", "success");
// }

async function handleSetStatus(id: string, status: ReviewStatus) {
  try {
    await store.setStatus(id, status);
    // const label =
    //   status === "approved"
    //     ? "Disetujui"
    //     : status === "rejected"
    //       ? "Ditolak"
    //       : "Pending";
    // showToast(`Status: ${label}`, "status");

    const statusMap = {
      new: "New",
      pending: "Pending",
      approved: "Disetujui",
      rejected: "Ditolak",
    };

    showToast(`Status: ${statusMap[status]}`, "status");
  } catch (error) {
    console.error(error);
  }
}

const refreshComments = async () => {
  const documentId = store.currentDocumentId;
  if (!documentId) return;

  try {
    if (await store.loadComments(documentId)) {
      showToast("Komentar diperbarui", "success");
    }
  } catch (error) {
    if (store.currentDocumentId === documentId) {
      showToast("Gagal memperbarui komentar", "error");
    }
    console.error(error);
  }
};
</script>

<template>
  <aside class="sidebar">
    <!-- Header -->
    <div class="sidebar-header">
      <h2 class="sidebar-title">
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.75"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path
            d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"
          />
        </svg>
        Review Notes
      </h2>
      <div class="flex gap-1 items-center">
        <span v-if="store.totalComments > 0" class="total-count">{{
          store.totalComments
        }}</span>
        <Button
          aria-label="Save"
          severity="contrast"
          size="small"
          :pt="{
            root: {
              class:
                '!w-5 !h-5 !text-[var(--color-text-muted)]  hover:!bg-[var(--color-text)] hover:!text-white !border-[var(--color-border)]',
            },
          }"
          rounded
          outlined
          @click="refreshComments"
        >
          <i class="pi pi-sync" style="font-size: 0.65rem"></i
        ></Button>
      </div>
    </div>

    <!-- Filter tabs -->
    <div v-if="store.totalComments > 0" class="filter-bar">
      <button
        v-for="tab in filterTabs"
        :key="tab.key"
        class="filter-tab"
        :class="{ active: store.filterStatus === tab.key }"
        @click="store.setFilterStatus(tab.key)"
      >
        {{ tab.label }}
        <span class="tab-count" :class="tab.key">{{
          store.statusCounts[tab.key]
        }}</span>
      </button>
    </div>

    <!-- Empty state -->
    <div v-if="store.totalComments === 0" class="empty-state">
      <div class="empty-icon">
        <svg
          width="32"
          height="32"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path
            d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"
          />
        </svg>
      </div>
      <!-- <p class="empty-title">Belum ada notes</p>
      <p class="empty-desc">Drag area atau teks pada PDF untuk menambahkan anotasi pertama.</p> -->
    </div>

    <!-- Empty filter -->
    <div v-else-if="store.commentsByPage.length === 0" class="empty-state">
      <div class="empty-icon" style="opacity: 0.25">
        <svg
          width="28"
          height="28"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1"
        >
          <circle cx="11" cy="11" r="8" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
      </div>
      <p class="empty-title">Tidak ada hasil</p>
      <p class="empty-desc">
        Tidak ada komentar dengan status "{{ currentFilterLabel }}".
      </p>
    </div>

    <!-- Accordion per halaman -->
    <div v-else class="comment-list">
      <div
        v-for="group in store.commentsByPage"
        :key="group.page"
        class="page-group"
      >
        <!-- Header accordion — klik untuk buka/tutup -->
        <button
          class="page-group-header"
          :class="{
            open: isOpen(group.page),
            'has-active': groupHasActive(group),
          }"
          @click="togglePage(group.page)"
        >
          <div class="page-group-left">
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2.5"
              stroke-linecap="round"
            >
              <path
                d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"
              />
              <polyline points="14 2 14 8 20 8" />
            </svg>
            <span class="page-group-label">{{ formatPageLabel(group.page) }}</span>
            <span class="page-group-count">{{ group.items.length }} notes</span>
          </div>
          <svg
            class="chevron"
            :class="{ rotated: isOpen(group.page) }"
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.5"
            stroke-linecap="round"
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>

        <!-- List komentar — hanya tampil kalau accordion terbuka -->
        <Transition name="accordion">
          <div v-if="isOpen(group.page)" class="page-group-body">
            <TransitionGroup name="comment-anim">
              <CommentItem
                v-for="comment in group.items"
                :key="comment.id"
                :comment="comment"
                :page-label="formatPageLabel(comment.pageNumber)"
                :is-active="store.activeCommentId === comment.id"
                :is-member="isMember"
                @click="handleCommentClick(comment.id)"
                @delete="handleDelete(comment.id)"
                @edit="handleEdit(comment, $event)"
                @set-status="(s) => handleSetStatus(comment.id, s)"
              />
            </TransitionGroup>
          </div>
        </Transition>
      </div>
    </div>

    <!-- Toast -->
    <Transition name="fade">
      <div v-if="toast.show" class="toast" :class="toast.type" role="status">
        <svg
          v-if="toast.type === 'deleted'"
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
        >
          <polyline points="3 6 5 6 21 6" />
          <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
        </svg>
        <svg
          v-else-if="toast.type !== 'error'"
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2.5"
        >
          <polyline points="20 6 9 17 4 12" />
        </svg>
        {{ toast.message }}
      </div>
    </Transition>

    <!-- Comment form -->
    <CommentForm
      :visible="showEditForm"
      mode="edit"
      :initial-text="editingComment?.text"
      :page-number="editingComment?.pageNumber ?? 1"
      :anchor-x="editAnchor.x"
      :anchor-y="editAnchor.y"
      :anchor-width="editAnchor.w"
      :anchor-height="editAnchor.h"
      :selected-text="editingComment?.selectedText"
      @save="handleEditSave"
      @cancel="showEditForm = false"
    />
  </aside>
</template>

<style scoped>
.sidebar {
  width: var(--sidebar-width);
  background: var(--color-surface);
  border-left: 1px solid var(--color-border);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  flex-shrink: 0;
  position: relative;
}

.sidebar-header {
  padding: 15px 16px 13px;
  border-bottom: 1px solid var(--color-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
}
.sidebar-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 600;
  margin: 0;
  color: var(--color-text);
}
.total-count {
  /* font-family: "JetBrains Mono", monospace; */
  font-size: 11px;
  background: var(--color-bg);
  border: 1px solid var(--color-border);
  border-radius: 99px;
  padding: 1px 8px;
  color: var(--color-text-muted);
}

/* Filter bar */
.filter-bar {
  display: flex;
  padding: 8px 10px;
  gap: 4px;
  border-bottom: 1px solid var(--color-border);
  flex-shrink: 0;
  background: var(--color-bg);
}
.filter-tab {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  padding: 5px 6px;
  border-radius: 7px;
  border: none;
  background: transparent;
  font-size: 10px;
  font-weight: 500;
  color: var(--color-text-muted);
  cursor: pointer;
  transition: all 0.15s;
  /* font-family: "DM Sans", sans-serif; */
  white-space: nowrap;
}
.filter-tab:hover {
  background: white;
  color: var(--color-text);
}
.filter-tab.active {
  background: white;
  color: var(--color-text);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.08);
}

.tab-count {
  /* font-family: "JetBrains Mono", monospace; */
  font-size: 9px;
  font-weight: 700;
  padding: 1px 5px;
  border-radius: 99px;
  line-height: 1.4;
}
.tab-count.all {
  background: #e5e7eb;
  color: #374151;
}
.tab-count.pending {
  background: #fef3c7;
  color: #92400e;
}
.tab-count.approved {
  background: #dcfce7;
  color: #166534;
}
.tab-count.rejected {
  background: #fee2e2;
  color: #991b1b;
}

/* Empty state */
.empty-state {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 32px 24px;
  text-align: center;
  gap: 10px;
  color: var(--color-text-muted);
}
.empty-icon {
  opacity: 0.3;
  margin-bottom: 4px;
}
.empty-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--color-text);
  margin: 0;
  opacity: 0.5;
}
.empty-desc {
  font-size: 12px;
  line-height: 1.6;
  margin: 0;
  opacity: 0.6;
  max-width: 220px;
}

/* Accordion list */
.comment-list {
  flex: 1;
  overflow-y: auto;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.page-group {
  border-radius: 10px;
  border: 1px solid var(--color-border);
  background: var(--color-surface);
}

/* Header accordion */
.page-group-header {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 11px 14px;
  background: var(--color-text);
  border: none;
  cursor: pointer;
  transition: background 0.15s;
  border-radius: 10px;
}

.page-group-header.open {
  border-radius: 10px 10px 0 0;
}

.page-group-header:hover {
  background: #2d2520;
}

.page-group-header.has-active {
  background: #1e3a5f;
}

.page-group-left {
  display: flex;
  align-items: center;
  gap: 7px;
}

.page-group-label {
  font-size: 12px;
  font-weight: 700;
  color: white;
  letter-spacing: 0.01em;
}

.page-group-count {
  /* font-family: "JetBrains Mono", monospace; */
  font-size: 10px;
  font-weight: 600;
  background: rgba(255, 255, 255, 0.15);
  color: rgba(255, 255, 255, 0.85);
  padding: 1px 7px;
  border-radius: 99px;
}

.page-group-header svg {
  opacity: 0.7;
  color: white;
}

.chevron {
  transition: transform 0.25s ease;
  flex-shrink: 0;
  color: white;
  opacity: 0.7;
}
.chevron.rotated {
  transform: rotate(180deg);
}

/* Body accordion */
.page-group-body {
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  border-top: 1px solid var(--color-border);
  border-radius: 0 0 10px 10px;
  background: var(--color-bg);
}

/* Animasi simpel — cukup fade, hindari max-height yang bikin bug */
.accordion-enter-active {
  transition: opacity 0.2s ease;
}
.accordion-leave-active {
  transition: opacity 0.15s ease;
}
.accordion-enter-from,
.accordion-leave-to {
  opacity: 0;
}

/* Comment list animation */
.comment-anim-enter-active,
.comment-anim-leave-active {
  transition: all 0.2s ease;
}
.comment-anim-enter-from {
  opacity: 0;
  transform: translateY(-6px);
}
.comment-anim-leave-to {
  opacity: 0;
  transform: translateX(16px);
}

/* Toast */
.toast {
  position: absolute;
  bottom: 16px;
  left: 50%;
  transform: translateX(-50%);
  color: white;
  font-size: 12px;
  font-weight: 500;
  padding: 7px 14px;
  border-radius: 99px;
  display: flex;
  align-items: center;
  gap: 7px;
  white-space: nowrap;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.2);
  z-index: 10;
}
.toast.deleted {
  background: #374151;
}
.toast.status {
  background: #1d4ed8;
}
.toast.success {
  background: #15803d;
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
