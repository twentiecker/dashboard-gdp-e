<script setup lang="ts">
import { ref, watch, onMounted, onBeforeUnmount } from "vue";
import { useRoute } from "vue-router";
import AppHeader from "./components/AppHeader.vue";
import PdfViewer from "./components/PdfViewer.vue";
import CommentSidebar from "./components/CommentSidebar.vue";
import { useCommentStore } from "./stores/comment.store.js";
import { useDocumentStore } from "./stores/document.store.ts";

const route = useRoute();
const commentStore = useCommentStore();
const documentStore = useDocumentStore();
const isSidebarOpen = ref(true);
const pageLabels = ref<(string | null)[]>([]);
const commentPollInterval = 5000;
let commentPollTimer: number | undefined;
let commentsReady = false;
let documentLoadVersion = 0;

async function refreshComments() {
  const documentId = commentStore.currentDocumentId;
  if (!documentId || window.document.hidden) return;
  try {
    await commentStore.loadComments(documentId);
  } catch (error) {
    console.error("Gagal memperbarui komentar", error);
  }
}

function stopCommentPolling() {
  window.clearInterval(commentPollTimer);
  commentPollTimer = undefined;
}

function startCommentPolling() {
  if (!commentsReady || window.document.hidden || commentPollTimer !== undefined) return;
  commentPollTimer = window.setInterval(refreshComments, commentPollInterval);
}

function handleVisibilityChange() {
  if (window.document.hidden) {
    stopCommentPolling();
  } else if (commentsReady) {
    void refreshComments();
    startCommentPolling();
  }
}

async function loadDocument() {
  const version = ++documentLoadVersion;
  commentsReady = false;
  stopCommentPolling();
  const id = route.params.documentId;
  pageLabels.value = [];
  commentStore.clearComments();
  if (typeof id !== "string") return;

  await documentStore.loadDocument(id);
  const pdf = documentStore.document;
  if (version !== documentLoadVersion || pdf?.id !== id) return;

  try {
    await commentStore.loadComments(pdf.documentId);
  } catch (error) {
    console.error("Gagal memuat komentar", error);
  }
  if (version !== documentLoadVersion) return;

  commentsReady = true;
  startCommentPolling();
}

watch(() => route.params.documentId, loadDocument, { immediate: true });

onMounted(() => {
  window.document.addEventListener("visibilitychange", handleVisibilityChange);
});

onBeforeUnmount(() => {
  documentLoadVersion++;
  window.document.removeEventListener("visibilitychange", handleVisibilityChange);
  stopCommentPolling();
  documentStore.clearDocument();
  commentStore.clearComments();
});
</script>

<template>
  <div class="app-shell">
    <AppHeader
      :title="documentStore.document?.title ?? 'Loading…'"
      :comment-count="commentStore.totalComments"
      :is-sidebar-open="isSidebarOpen"
      @toggle-sidebar="isSidebarOpen = !isSidebarOpen"
    />

    <div class="app-body">
      <!-- Loading state -->
      <!-- <div v-if="loadingDoc" class="state-screen"> -->
      <div v-if="documentStore.loading" class="state-screen">
        <div class="state-inner">
          <div class="spinner" />
          <p class="state-label">Loading document…</p>
        </div>
      </div>

      <!-- Error state -->
      <!-- <div v-else-if="docError" class="state-screen"> -->
      <div v-else-if="documentStore.error" class="state-screen">
        <div class="state-inner error">
          <svg
            width="40"
            height="40"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
          >
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          <!-- <p class="state-label">{{ docError }}</p> -->
          <p class="state-label">{{ documentStore.error }}</p>
          <button class="btn-primary" @click="loadDocument">Retry</button>
        </div>
      </div>

      <!-- Main content -->
      <template v-else-if="documentStore.document">
        <PdfViewer
          :pdf-url="documentStore.document.pdfUrl"
          :document-id="documentStore.document.documentId"
          :class="{ 'sidebar-open': isSidebarOpen }"
          :status="documentStore.document.status"
          @page-labels="pageLabels = $event"
        />
        <Transition name="slide-sidebar">
          <CommentSidebar
            v-if="isSidebarOpen"
            class="review-sidebar"
            :document-id="documentStore.document.documentId"
            :is-member="documentStore.document.canReview"
            :page-labels="pageLabels"
          />
        </Transition>
      </template>
    </div>
  </div>
</template>

<style scoped>
.app-shell {
  display: flex;
  flex-direction: column;
  height: calc(100vh - var(--navbar-height));
  overflow: hidden;
}

.app-body {
  display: flex;
  flex: 1;
  min-height: 0;
  overflow: hidden;
  position: relative;
}

@media (max-width: 680px) {
  .app-body > .review-sidebar {
    position: absolute;
    inset: 0 0 0 auto;
    width: min(var(--sidebar-width), calc(100% - 24px));
    z-index: 20;
  }
}

.state-screen {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
}

.state-inner {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
  color: var(--color-text-muted);
}

.state-inner.error {
  color: #dc2626;
}

.state-label {
  font-size: 14px;
  font-weight: 500;
  margin: 0;
}

.spinner {
  width: 36px;
  height: 36px;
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

.btn-primary {
  padding: 8px 20px;
  background: var(--color-accent);
  color: white;
  border: none;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  font-family: inherit;
}

.btn-primary:hover {
  background: var(--color-accent-dark);
}

.slide-sidebar-enter-active,
.slide-sidebar-leave-active {
  transition:
    transform 0.25s ease,
    opacity 0.25s ease;
}
.slide-sidebar-enter-from,
.slide-sidebar-leave-to {
  transform: translateX(100%);
  opacity: 0;
}
</style>
