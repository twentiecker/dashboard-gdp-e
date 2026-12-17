import { defineStore } from "pinia";
import { ref } from "vue";

import type { PdfDocument } from "../types/document/document";
import * as service from "../services/document.service";

export const useDocumentStore = defineStore("document", () => {
  const document = ref<PdfDocument | null>(null);

  const loading = ref(false);
  const error = ref<string | null>(null);
  let activeRequest = 0;

  async function loadDocument(documentId: string) {
    clearDocument();
    const request = activeRequest;
    loading.value = true;
    error.value = null;

    try {
      const nextDocument = await service.getDocumentById(documentId);
      if (request === activeRequest) {
        document.value = nextDocument;
      } else {
        URL.revokeObjectURL(nextDocument.pdfUrl);
      }
    } catch (err) {
      if (request !== activeRequest) return;
      error.value =
        err instanceof Error ? err.message : "Failed to load document";
    } finally {
      if (request === activeRequest) loading.value = false;
    }
  }

  function clearDocument() {
    activeRequest++;
    if (document.value) URL.revokeObjectURL(document.value.pdfUrl);
    document.value = null;
    loading.value = false;
  }

  return {
    document,
    loading,
    error,

    loadDocument,
    clearDocument,
  };
});
