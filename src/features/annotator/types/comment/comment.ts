import type { AnnotationType, Rect, ReviewStatus, UserSummary } from "./common";

export interface StatusHistory {
  status: ReviewStatus;
  changedAt: string;
  reviewerName: string;
  reason?: "comment_edited" | null;
}

export interface PdfComment {
  id: string;
  documentId: string;
  pageNumber: number;
  type: AnnotationType;
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  selectedText?: string;
  highlightRects?: Rect[];
  status: ReviewStatus;
  statusHistory: StatusHistory[];
  creator: UserSummary;
  createdAt: string;
}

export interface SelectionRect {
  pageNumber: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface HighlightRange {
  pageNumber: number;
  selectedText: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rects: Rect[];
  domRange: Range;
}

export interface CreateCommentPayloadDTO {
  documentId: string;
  pageNumber: number;
  type: AnnotationType;
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  selectedText?: string;
  highlightRects?: Rect[];
}
