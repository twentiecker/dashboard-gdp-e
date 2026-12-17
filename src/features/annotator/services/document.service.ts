import * as api from "../api/document.api";
import { fromApi } from "../mapper/document.mapper";
import { getProjectPdf } from "../../../services/projectService";
import type { PdfDocument } from "../types/document/document";

export async function getDocumentById(id: string): Promise<PdfDocument> {
  const { data } = await api.getDocumentById(id);
  const { data: pdf } = await getProjectPdf(data.id);
  return fromApi(data, URL.createObjectURL(pdf));
}
