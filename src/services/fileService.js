import api from "@/services/api";

// Move authenticated transfers off URLs cached before the CORS headers changed.
const fileTransferOptions = {
  responseType: "blob",
  params: { v: 2 },
};

export const getRecentFiles = (limit = 6) => {
  return api.get(`/api/v1/files/data/recent?limit=${limit}`);
};

export const getFiles = (category) => {
  return api.get(`/api/v1/files/${category}`);
};

export const getDownloadBlob = (id) => {
  return api.get(`/api/v1/files/download/${id}`, fileTransferOptions);
};

export const getPreviewBlob = (filename, fileId) => {
  return api.get(`/api/v1/files/view/${encodeURIComponent(filename)}`, {
    ...fileTransferOptions,
    params: { file_id: fileId },
  });
};

export const uploadFile = (formData, onProgress) => {
  return api.post("/api/v1/files/upload", formData, {
    headers: {
      "Content-Type": "multipart/form-data",
    },
    onUploadProgress: (progressEvent) => {
      if (onProgress) {
        const percent = Math.round(
          (progressEvent.loaded * 100) / progressEvent.total,
        );
        onProgress(percent);
      }
    },
  });
};

export const deleteFile = (id) => {
  return api.delete("/api/v1/files", {
    params: {
      id: id,
    },
  });
};
