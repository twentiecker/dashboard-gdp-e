export type AnnotationType = "area" | "highlight";

export type ReviewStatus = "new" | "pending" | "approved" | "rejected";

export interface UserSummary {
  id: number;
  name: string;
  email: string;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
