import { ref } from "vue";
import {
  createProject,
  uploadProjectDocument,
  deleteProject,
  updateProject,
  deleteProjectDocument,
  setFinishDocument,
} from "../services/projectService";
// import { createProject } from "@/api/project";

export function useRequest(apiFunction) {
  const loading = ref(false);
  const error = ref(null);

  const submit = async (...args) => {
    loading.value = true;
    error.value = null;

    try {
      const response = await apiFunction(...args);

      return {
        success: true,
        data: response.data,
      };
    } catch (err) {
      // error.value = err.response?.data?.detail ?? "Terjadi kesalahan.";

      // return {
      //   success: false,
      //   message: error.value,
      // };

      const detail = err.response?.data?.detail;
      const issues = detail?.errors ?? err.response?.data?.errors;

      return {
        success: false,
        status: err.response?.status,
        error: detail,
        issues: Array.isArray(issues) ? issues : [],
        message:
          typeof detail === "string"
            ? detail
            : (detail?.message ?? "Terjadi kesalahan."),
      };
    } finally {
      loading.value = false;
    }
  };

  return {
    loading,
    error,
    submit,
  };
}

export function useProject() {
  return useRequest(createProject);
}

export function useProjectDocument() {
  return useRequest(uploadProjectDocument);
}

export function useDeleteProject() {
  return useRequest(deleteProject);
}

export function useDeleteProjectDocument() {
  return useRequest(deleteProjectDocument);
}

export function useFinishDocument() {
  return useRequest(setFinishDocument);
}

export function useUpdateProject() {
  return useRequest(updateProject);
}
