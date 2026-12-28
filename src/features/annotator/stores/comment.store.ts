import { defineStore } from "pinia";
import { ref, computed } from "vue";
import type { ReviewStatus } from "../types/comment/common";
import type {
  PdfComment,
  CreateCommentPayloadDTO,
} from "../types/comment/comment";
// import { getComments, saveComments } from "../services/commentService";
import * as service from "../services/comment.service";
// import {
//   getCommentsApi,
//   createCommentApi,
//   deleteCommentApi,
//   updateCommentApi,
//   updateCommentStatusApi,
// } from "../services/comment.service";
// import { getCurrentReviewerName } from "../services/reviewerService";

type RichComment = PdfComment & {
  highlightRects?: Array<{
    x: number;
    y: number;
    width: number;
    height: number;
  }>;
};

export const useCommentStore = defineStore("comment", () => {
  const comments = ref<RichComment[]>([]);
  const activeCommentId = ref<string | null>(null);
  const currentDocumentId = ref<string | null>(null);
  let documentVersion = 0;
  let mutationVersion = 0;
  let pendingLoad: Promise<boolean> | null = null;
  const filterStatus = ref<ReviewStatus | "all">("all");

  // dikelompokkan per halaman (asc), dalam halaman diurutkan terbaru dulu
  const commentsByPage = computed(() => {
    const source =
      filterStatus.value === "all"
        ? comments.value
        : comments.value.filter((c) => c.status === filterStatus.value);

    const map = new Map<number, RichComment[]>();
    for (const c of source) {
      if (!map.has(c.pageNumber)) map.set(c.pageNumber, []);
      map.get(c.pageNumber)!.push(c);
    }

    map.forEach((group) =>
      group.sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      ),
    );

    return [...map.entries()]
      .sort(([a], [b]) => a - b)
      .map(([page, items]) => ({ page, items }));
  });

  const totalComments = computed(() => comments.value.length);

  const statusCounts = computed(() => ({
    all: comments.value.length,
    new: comments.value.filter((c) => c.status === "new").length,
    pending: comments.value.filter((c) => c.status === "pending").length,
    approved: comments.value.filter((c) => c.status === "approved").length,
    rejected: comments.value.filter((c) => c.status === "rejected").length,
  }));

  // dipake PdfViewer buat numbering anotasi
  const sortedCommentsByNewest = computed(() =>
    [...comments.value].sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    ),
  );

  function commentsByDocumentId(documentId: string) {
    return comments.value.filter((c) => c.documentId === documentId);
  }

  function clearComments() {
    documentVersion++;
    pendingLoad = null;
    currentDocumentId.value = null;
    activeCommentId.value = null;
    comments.value = [];
  }

  function loadComments(documentId: string): Promise<boolean> {
    if (currentDocumentId.value !== documentId) clearComments();
    currentDocumentId.value = documentId;
    if (pendingLoad) return pendingLoad;

    const version = documentVersion;
    const revision = mutationVersion;
    pendingLoad = service.getComments(documentId).then((loaded) => {
      if (version !== documentVersion || revision !== mutationVersion) return false;

      // migrasi komentar lama yang belum punya status
      comments.value = loaded.map((c) => ({
        ...c,
        status: c.status ?? "pending",
        statusHistory: c.statusHistory ?? [],
      }));
      if (!comments.value.some((c) => c.id === activeCommentId.value)) {
        activeCommentId.value = null;
      }
      return true;
    }).finally(() => {
      if (version === documentVersion) pendingLoad = null;
    });
    return pendingLoad;
  }

  // async function addComment(comment: RichComment) {
  async function createComment(payload: CreateCommentPayloadDTO) {
    // // Konfigurasi LocalStorage
    // comments.value.push({ ...comment, status: "pending", statusHistory: [] });
    // await persistComments(comment.documentId);

    // Konfigurasi API
    // const created = await createCommentApi(comment as PdfComment);
    const version = documentVersion;
    const created = await service.createComment(payload);

    if (version === documentVersion && currentDocumentId.value === payload.documentId) {
      mutationVersion++;
      if (!comments.value.some((c) => c.id === created.id)) comments.value.push(created);
    }
    // comments.value.push(created as RichComment);

    return created;
  }

  async function deleteComment(id: string) {
    // // Konfigurasi LocalStorage
    // const docId = comments.value.find((c) => c.id === id)?.documentId;
    // comments.value = comments.value.filter((c) => c.id !== id);
    // if (activeCommentId.value === id) activeCommentId.value = null;
    // if (docId) await persistComments(docId);

    // Konfigurasi API
    // await deleteCommentApi(id);
    const version = documentVersion;
    await service.deleteComment(id);
    if (version !== documentVersion) return;
    mutationVersion++;
    comments.value = comments.value.filter((c) => c.id !== id);
    if (activeCommentId.value === id) {
      activeCommentId.value = null;
    }
  }

  async function updateComment(id: string, text: string) {
    // Konfigurasi API
    // const updated = await updateCommentApi(id, text);
    const version = documentVersion;
    const updated = await service.updateComment(id, text);
    if (version !== documentVersion) return;
    mutationVersion++;
    const index = comments.value.findIndex((c) => c.id === id);
    if (index >= 0) {
      comments.value[index] = updated as RichComment;
    }
  }

  async function setStatus(id: string, status: ReviewStatus) {
    // // Konfigurasi LocalStorage
    // const comment = comments.value.find((c) => c.id === id);
    // if (!comment) return;

    // // TODO: reviewerName dari auth store pas login udah jalan
    // comment.status = status;
    // comment.statusHistory = [
    //   ...(comment.statusHistory ?? []),
    //   {
    //     status,
    //     changedAt: new Date().toISOString(),
    //     reviewerName: getCurrentReviewerName(),
    //   },
    // ];
    // await persistComments(comment.documentId);

    // Konfigurasi API
    const comment = comments.value.find((c) => c.id === id);
    if (!comment) return;
    const currStatus = comment.statusHistory[comment.statusHistory.length - 1]?.status;

    if (currStatus === status) return;

    // const updated = await updateCommentStatusApi(id, status);
    const version = documentVersion;
    const updated = await service.updateCommentStatus(id, status);
    if (version !== documentVersion) return;
    mutationVersion++;
    const index = comments.value.findIndex((c) => c.id === id);
    if (index !== -1) {
      comments.value[index] = updated;
    }
  }

  function setActiveComment(id: string | null) {
    activeCommentId.value = id;
  }

  function setFilterStatus(s: ReviewStatus | "all") {
    filterStatus.value = s;
  }

  // async function clearCommentsByDocument(documentId: string) {
  //   comments.value = comments.value.filter((c) => c.documentId !== documentId);
  //   await saveComments(documentId, []);
  // }

  // async function persistComments(documentId: string) {
  //   const forDoc = comments.value.filter((c) => c.documentId === documentId);
  //   await saveComments(documentId, forDoc as PdfComment[]);
  // }

  return {
    comments,
    activeCommentId,
    currentDocumentId,
    filterStatus,
    commentsByPage,
    totalComments,
    statusCounts,
    sortedCommentsByNewest,
    commentsByDocumentId,
    loadComments,
    clearComments,
    createComment,
    deleteComment,
    updateComment,
    setStatus,
    setActiveComment,
    setFilterStatus,
    // clearCommentsByDocument,
    // persistComments,
  };
});
