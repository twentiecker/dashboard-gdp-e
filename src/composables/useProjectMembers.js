import { ref } from "vue";
import {
  searchProjectMemberCandidates,
  addProjectMember,
  deleteProjectMember,
} from "@/services/projectService";

export function getProjectMemberError(error, fallback) {
  const { status, data } = error.response ?? {};
  if (!status) return "Server tidak dapat dihubungi. Coba lagi.";
  if (status >= 500) return fallback;
  if (status === 409) return "Pengguna sudah menjadi anggota proyek.";
  return (
    (typeof data?.detail === "string" ? data.detail : data?.detail?.message) ||
    data?.message ||
    data?.errors?.[0]?.message ||
    fallback
  );
}

export function useProjectMembers() {
  const searchResults = ref([]);
  const searchError = ref("");
  const hasSearched = ref(false);
  const loadingSearch = ref(false);
  const loadingAdd = ref(false);
  const loadingDelete = ref(false);
  let latestSearch = 0;

  const searchProjectMembers = async (projectId, keyword) => {
    if (!projectId || !keyword || keyword.trim().length < 2) {
      clearSearch();
      return;
    }

    const request = ++latestSearch;
    searchError.value = "";
    searchResults.value = [];
    hasSearched.value = true;
    loadingSearch.value = true;

    try {
      const results = await searchProjectMemberCandidates(projectId, keyword.trim());
      if (request === latestSearch) searchResults.value = results;
    } catch (error) {
      if (request === latestSearch) {
        searchError.value = getProjectMemberError(error, "Gagal mencari calon anggota.");
      }
    } finally {
      if (request === latestSearch) loadingSearch.value = false;
    }
  };

  const addMember = async (projectId, userId) => {
    loadingAdd.value = true;

    try {
      return await addProjectMember(projectId, userId);
    } finally {
      loadingAdd.value = false;
    }
  };

  const removeMember = async (projectId, userId) => {
    loadingDelete.value = true;

    try {
      return await deleteProjectMember(projectId, userId);
    } finally {
      loadingDelete.value = false;
    }
  };

  const clearSearch = () => {
    latestSearch++;
    searchResults.value = [];
    searchError.value = "";
    hasSearched.value = false;
    loadingSearch.value = false;
  };

  return {
    searchResults,
    searchError,
    hasSearched,
    loadingSearch,
    loadingAdd,
    loadingDelete,

    searchProjectMembers,
    addMember,
    removeMember,
    clearSearch,
  };
}
