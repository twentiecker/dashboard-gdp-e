// import type { DocumentStatus } from "./document";
import type { DocumentStatus } from "./common";
import type { UserSummary } from "../comment/common";

export interface DocumentResponseDTO {
  id: string;
  project_id: string;
  document_id: string;
  document: string;
  file_path: string;
  status: DocumentStatus;
  creator: UserSummary;
  created_at: string;
  can_review: boolean;
}
