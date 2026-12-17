// import api from "../../../services/api";
import * as api from "../api/comment.api";
import { fromApi, toApi } from "../mapper/comment.mapper";
import type {
  PdfComment,
  CreateCommentPayloadDTO,
} from "../types/comment/comment";
import type { ReviewStatus } from "../types/comment/common";
// import type { PdfComment, ReviewStatus } from "../types/comment/comment";

// function key(documentId: string): string {
//   return `pdf-comments:${documentId}`;
// }

// // semua masih localStorage, nanti ganti ke API call
// export async function getComments(documentId: string): Promise<PdfComment[]> {
//   const raw = localStorage.getItem(key(documentId));
//   if (!raw) return [];
//   try {
//     return JSON.parse(raw) as PdfComment[];
//   } catch {
//     return [];
//   }
// }

// function fromApi(comment: any): PdfComment {
//   return {
//     id: comment.id,

//     documentId: comment.document_id,
//     pageNumber: comment.page_number,

//     type: comment.type,

//     x: comment.x,
//     y: comment.y,
//     width: comment.width,
//     height: comment.height,

//     text: comment.text,

//     selectedText: comment.selected_text,
//     highlightRects: comment.highlight_rects,

//     status: comment.status,

//     statusHistory:
//       comment.status_history?.map((h: any) => ({
//         status: h.status,
//         changedAt: h.changed_at,
//         reviewerName: h.reviewer_name,
//       })) ?? [],

//     // createdBy: comment.created_by,
//     creator: comment.creator,
//     createdAt: comment.created_at,
//   };
// }

export async function getComments(documentId: string): Promise<PdfComment[]> {
  // const { data } = await api.get(`api/v1/comments/document/${documentId}`);

  // return data.map(fromApi);

  const { data } = await api.getComments(documentId);
  return data.map(fromApi);
}

// export async function saveComments(
//   documentId: string,
//   comments: PdfComment[],
// ): Promise<void> {
//   localStorage.setItem(key(documentId), JSON.stringify(comments));
// }

// export async function createComment(comment: PdfComment): Promise<PdfComment> {
//   const existing = await getComments(comment.documentId);
//   await saveComments(comment.documentId, [...existing, comment]);
//   return comment;
// }

// function toApi(comment: PdfComment) {
//   return {
//     id: comment.id,

//     document_id: comment.documentId,
//     page_number: comment.pageNumber,

//     type: comment.type,

//     x: comment.x,
//     y: comment.y,
//     width: comment.width,
//     height: comment.height,

//     text: comment.text,

//     selected_text: comment.selectedText,
//     highlight_rects: comment.highlightRects,
//   };
// }

export async function createComment(
  // comment: PdfComment,
  payload: CreateCommentPayloadDTO,
): Promise<PdfComment> {
  // const { data } = await api.post("/api/v1/comments", toApi(comment));

  // return fromApi(data);

  const { data } = await api.createComment(toApi(payload));

  return fromApi(data);
}

// export async function updateComment(
//   commentId: string,
//   payload: Partial<PdfComment>,
// ): Promise<PdfComment> {
//   const { data } = await api.put(`/comments/${commentId}`, payload);

//   return data;
// }

// export async function deleteComment(
//   documentId: string,
//   commentId: string,
// ): Promise<void> {
//   const existing = await getComments(documentId);
//   await saveComments(
//     documentId,
//     existing.filter((c) => c.id !== commentId),
//   );
// }

export async function deleteComment(commentId: string): Promise<void> {
  // await api.delete(`/api/v1/comments/${commentId}`);
  await api.deleteComment(commentId);
}

export async function updateComment(
  commentId: string,
  text: string,
): Promise<PdfComment> {
  // const { data } = await api.patch(`/api/v1/comments/${commentId}`, {
  //   text,
  // });

  // return fromApi(data);

  const { data } = await api.updateComment(commentId, text);
  return fromApi(data);
}

export async function updateCommentStatus(
  commentId: string,
  status: ReviewStatus,
): Promise<PdfComment> {
  // const { data } = await api.patch(`/api/v1/comments/${commentId}/status`, {
  //   status,
  // });

  // return fromApi(data);

  const { data } = await api.updateCommentStatus(commentId, status);
  return fromApi(data);
}
