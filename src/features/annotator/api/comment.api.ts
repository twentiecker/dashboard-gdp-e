import api from "../../../services/api";
import type { ReviewStatus } from "../types/comment/common";
import type { CreateCommentRequestDTO } from "../types/comment/comment.dto";
// import type { ReviewStatus } from "../types/comment/comment";
// import type { CreateCommentPayload } from "../types/comment/comment.dto";

export async function getComments(documentId: string) {
  return api.get(`/api/v1/comments/document/${documentId}`);
}

export async function createComment(payload: CreateCommentRequestDTO) {
  return api.post("/api/v1/comments", payload);
}

export async function updateComment(id: string, text: string) {
  return api.patch(`/api/v1/comments/${id}`, {
    text,
  });
}

// export async function updateCommentStatus(id: string, status: string) {
export async function updateCommentStatus(id: string, status: ReviewStatus) {
  return api.patch(`/api/v1/comments/${id}/status`, {
    status,
  });
}

export async function deleteComment(id: string) {
  return api.delete(`/api/v1/comments/${id}`);
}
