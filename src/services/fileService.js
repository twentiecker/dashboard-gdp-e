import api from "@/services/api";

export const getRecentFiles = (limit = 6) => {
  return api.get(`/api/v1/files/data/recent?limit=${limit}`);
};

export const getFiles = (category) => {
  return api.get(`/api/v1/files/${category}`);
};

export const downloadFileUrl = (id) => {
  return import.meta.env.VITE_API_BASE_URL + "/api/v1/files/download/" + id;
};

// export const viewFileUrl = (id) => {
//   return import.meta.env.VITE_API_BASE_URL + "/api/v1/files/view/" + id;
// };

export const viewFileUrl = (filename) => {
  return import.meta.env.VITE_API_BASE_URL + "/api/v1/files/view/" + filename;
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
