import type { PdfDocument } from "../types/document/document";
import type { DocumentResponseDTO } from "../types/document/document.dto";

export function fromApi(document: DocumentResponseDTO, pdfUrl: string): PdfDocument {
  return {
    id: document.id,
    projectId: document.project_id,
    documentId: document.document_id,
    title: document.document,
    pdfUrl,
    status: document.status,
    creator: document.creator,
    createdAt: document.created_at,
    canReview: document.can_review,
  };
}
