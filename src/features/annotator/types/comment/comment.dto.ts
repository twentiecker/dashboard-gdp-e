import type { AnnotationType, Rect, ReviewStatus, UserSummary } from "./common";

export interface CreateCommentRequestDTO {
  document_id: string;
  page_number: number;
  type: AnnotationType;
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  selected_text?: string;
  highlight_rects?: Rect[];
}

export interface CommentResponseDTO {
  id: string;
  document_id: string;
  page_number: number;
  type: AnnotationType;
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  selected_text?: string;
  highlight_rects?: Rect[];
  status: ReviewStatus;
  status_history: {
    status: ReviewStatus;
    changed_at: string;
    reviewer_name: string;
    reason?: "comment_edited" | null;
  }[];
  creator: UserSummary;
  created_at: string;
}
