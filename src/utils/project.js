export function canAccessProject(project, userId) {
  return (
    project.creatorId === userId ||
    project.documents?.some((document) => document.creatorId === userId)
  );
}

export const MAX_PROJECT_DOCUMENTS = 10;
let nextDocumentId = 0;

export function createProjectDocumentDraft() {
  return { id: ++nextDocumentId, document: "", file: null, fileError: "" };
}

export function projectPdfError(file) {
  if (!file) return "Pilih file PDF.";
  if (!/\.pdf$/i.test(file.name)) return "Nama file harus berakhiran .pdf.";
  if (!file.size) return "File PDF kosong.";
  return "";
}

export function projectDocumentIssues(documents) {
  if (documents.length < 1 || documents.length > MAX_PROJECT_DOCUMENTS) {
    return [{ message: `Unggah 1 sampai ${MAX_PROJECT_DOCUMENTS} dokumen PDF.` }];
  }

  return documents.flatMap((draft, index) => {
    const location = { document: index + 1, filename: draft.file?.name };
    const issues = [];
    if (!draft.document.trim()) {
      issues.push({ ...location, message: "Judul dokumen wajib diisi." });
    }
    const error = draft.fileError || projectPdfError(draft.file);
    if (error) issues.push({ ...location, message: error });
    return issues;
  });
}
