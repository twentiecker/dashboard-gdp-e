import { useConfirm } from "primevue/useconfirm";
import { useToast } from "primevue/usetoast";

import {
  useDeleteProject,
  useDeleteProjectDocument,
  useFinishDocument,
} from "./useProject";

export function useProjectActions(loadProjects) {
  const confirm = useConfirm();
  const toast = useToast();

  const { submit: submitDeleteProject, loading: loadingDeleteProject } =
    useDeleteProject();

  const { submit: submitDeleteDocument, loading: loadingDeleteDocument } =
    useDeleteProjectDocument();

  const { submit: submitFinishDocument, loading: loadingFinishDocument } =
    useFinishDocument();

  const deleteProject = (project) => {
    const hasDocuments = project.documents?.length > 0;

    confirm.require({
      group: "templating",
      header: "Konfirmasi Hapus",
      icon: "pi pi-exclamation-triangle",

      message: hasDocuments
        ? `Project "${project.project}" masih memiliki ${project.documents.length} dokumen. Menghapus project akan menghapus seluruh dokumen yang terkait dan tindakan ini tidak dapat dibatalkan.\n\nApakah Anda yakin ingin melanjutkan?`
        : `Project "${project.project}" akan dihapus secara permanen. Tindakan ini tidak dapat dibatalkan.\n\nApakah Anda yakin ingin melanjutkan?`,

      acceptLabel: hasDocuments ? "Ya, Hapus Semua" : "Ya, Hapus",

      rejectLabel: "Batal",

      acceptClass: "p-button-danger",

      accept: async () => {
        const result = await submitDeleteProject(project.id, hasDocuments);

        if (result.success) {
          toast.add({
            severity: "success",
            summary: "Berhasil",
            detail: "Project berhasil dihapus.",
            life: 3000,
          });

          await loadProjects();
        } else {
          toast.add({
            severity: "error",
            summary: "Gagal",
            detail: result.message,
            life: 3000,
          });
        }
      },
    });
  };

  const deleteDocument = async (project, document) => {
    // ==========================
    // Konfirmasi delete biasa
    // ==========================
    confirm.require({
      group: "templating",
      header: "Konfirmasi Hapus",
      icon: "pi pi-exclamation-triangle",

      message:
        `Dokumen "${document.document}" akan dihapus secara permanen.\n\n` +
        "Tindakan ini tidak dapat dibatalkan.\n\n" +
        "Apakah Anda yakin ingin melanjutkan?",

      acceptLabel: "Ya, Hapus",
      rejectLabel: "Batal",
      acceptClass: "p-button-danger",

      accept: async () => {
        // ==========================
        // Coba delete biasa
        // ==========================
        const result = await submitDeleteDocument(
          project.id,
          document.id,
          false,
        );

        // ==========================
        // Berhasil
        // ==========================
        if (result.success) {
          toast.add({
            severity: "success",
            summary: "Berhasil",
            detail: "Dokumen berhasil dihapus.",
            life: 3000,
          });

          await loadProjects();
          return;
        }

        // ==========================
        // Masih ada komentar
        // ==========================
        if (result.status === 409 && result.error?.can_force_delete) {
          confirm.require({
            group: "templating",
            header: "Dokumen Masih Memiliki Komentar",
            icon: "pi pi-exclamation-triangle",

            message:
              `${result.message}\n\n` +
              "Menghapus dokumen juga akan menghapus seluruh komentar yang terkait. " +
              "Tindakan ini tidak dapat dibatalkan.\n\n" +
              "Apakah Anda yakin ingin melanjutkan?",

            acceptLabel: "Ya, Hapus Semua",
            rejectLabel: "Batal",

            acceptClass: "p-button-danger",

            accept: async () => {
              const forceResult = await submitDeleteDocument(
                project.id,
                document.id,
                true,
              );

              if (forceResult.success) {
                toast.add({
                  severity: "success",
                  summary: "Berhasil",
                  detail:
                    "Dokumen beserta seluruh komentarnya berhasil dihapus.",
                  life: 3000,
                });

                await loadProjects();
              } else {
                toast.add({
                  severity: "error",
                  summary: "Gagal",
                  detail: forceResult.message,
                  life: 3000,
                });
              }
            },
          });

          return;
        }

        // ==========================
        // Error lain
        // ==========================
        toast.add({
          severity: "error",
          summary: "Gagal",
          detail: result.message,
          life: 3000,
        });
      },
    });
  };

  const finishDocument = async (documentId) => {
    const result = await submitFinishDocument(documentId);
    if (result.success) {
      toast.add({
        severity: "success",
        summary: "Berhasil",
        detail: "Dokumen berhasil diselesaikan.",
        life: 3000,
      });

      await loadProjects();
      return;
    }
  };

  return {
    deleteProject,
    loadingDeleteProject,

    deleteDocument,
    loadingDeleteDocument,

    finishDocument,
    loadingFinishDocument,
  };
}
