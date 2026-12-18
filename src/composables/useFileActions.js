import { useToast } from "primevue/usetoast";
import { getDownloadBlob, getPreviewBlob } from "@/services/fileService";

export function useFileActions() {
  const toast = useToast();

  const notify = (summary, detail) => {
    toast.add({ group: "files", severity: "error", summary, detail, life: 5000 });
  };

  const showFileError = (summary, error) => {
    const status = error.response?.status;
    let detail = "File belum bisa diambil. Coba lagi.";
    if (status === 403) detail = "Kamu tidak punya izin untuk mengakses file ini.";
    if (status === 404) detail = "File tidak ditemukan.";
    notify(summary, detail);
  };

  const downloadFile = async (id, filename) => {
    try {
      const { data } = await getDownloadBlob(id);
      const url = URL.createObjectURL(data);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.append(link);
      try {
        link.click();
      } finally {
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (error) {
      showFileError("Download gagal", error);
    }
  };

  const viewFile = async (filename, fileId) => {
    const tab = window.open("about:blank", "_blank");
    if (!tab) {
      notify("Preview gagal", "Izinkan tab baru di browser lalu coba lagi.");
      return;
    }

    tab.opener = null;
    tab.document.body.textContent = "Memuat preview...";
    let url;
    try {
      const { data } = await getPreviewBlob(filename, fileId);
      if (tab.closed) return;
      url = URL.createObjectURL(data);
      tab.location.replace(url);
      const cleanup = window.setInterval(() => {
        if (!tab.closed) return;
        URL.revokeObjectURL(url);
        window.clearInterval(cleanup);
      }, 1000);
    } catch (error) {
      if (url) URL.revokeObjectURL(url);
      tab.close();
      showFileError("Preview gagal", error);
    }
  };

  return { downloadFile, viewFile };
}
