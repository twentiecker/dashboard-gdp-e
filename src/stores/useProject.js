import { defineStore } from "pinia";
import { ref } from "vue";
import { getProjects } from "@/services/projectService";

export const useProjectStore = defineStore("project", () => {
  /** @type {Array<{
   *  id: string,
   *  category: string,
   *  project: string,
   *  date: string,
   *  createdBy: string,
   *  creatorId: number,
   *  isMember: boolean,
   *  documents: Array
   * }>}
   */
  const projects = ref([]);
  const loading = ref(false);
  const error = ref(null);

  async function fetchProjects(category) {
    loading.value = true;
    error.value = null;

    try {
      projects.value = await getProjects(category);
    } catch (err) {
      console.error(err);
      error.value = err;
    } finally {
      loading.value = false;
    }
  }

  return {
    projects,
    loading,
    error,
    fetchProjects,
  };
});
