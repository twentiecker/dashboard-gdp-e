// // src/types/document.ts
// export interface PdfDocument {
//   documentId: string
//   title: string
//   pdfUrl: string
// }

import type { DocumentStatus } from "./common";
import type { UserSummary } from "../comment/common";

// src/types/document.ts
export interface PdfDocument {
  id: string;
  projectId: string;
  documentId: string;
  title: string;
  pdfUrl: string;
  status: DocumentStatus;
  creator: UserSummary;
  createdAt: string;
  canReview: boolean;
}
