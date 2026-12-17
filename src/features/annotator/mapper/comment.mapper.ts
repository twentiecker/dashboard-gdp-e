import type {
  PdfComment,
  StatusHistory,
  CreateCommentPayloadDTO,
} from "../types/comment/comment";
import type { CommentResponseDTO } from "../types/comment/comment.dto";

export function fromApi(comment: CommentResponseDTO): PdfComment {
  return {
    id: comment.id,

    documentId: comment.document_id,
    pageNumber: comment.page_number,

    type: comment.type,

    x: comment.x,
    y: comment.y,
    width: comment.width,
    height: comment.height,

    text: comment.text,

    selectedText: comment.selected_text,
    highlightRects: comment.highlight_rects,

    status: comment.status,

    statusHistory:
      comment.status_history?.map(
        (h): StatusHistory => ({
          status: h.status,
          changedAt: h.changed_at,
          reviewerName: h.reviewer_name,
          reason: h.reason,
        }),
      ) ?? [],

    // createdBy: comment.created_by,
    creator: comment.creator,
    createdAt: comment.created_at,
  };
}

// export function toApi(comment: PdfComment) {
export function toApi(payload: CreateCommentPayloadDTO) {
  return {
    // id: comment.id,

    document_id: payload.documentId,
    page_number: payload.pageNumber,

    type: payload.type,

    x: payload.x,
    y: payload.y,
    width: payload.width,
    height: payload.height,

    text: payload.text,

    selected_text: payload.selectedText,
    highlight_rects: payload.highlightRects,
  };
}
