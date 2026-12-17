import api from "../../../services/api";

export async function getDocumentById(id: string) {
  return api.get(`/api/v1/projects/document/${id}`);
}
