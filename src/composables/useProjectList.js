import { ref } from "vue";
import { getProjects } from "@/services/projectService";

export function useProjectList() {
  const projects = ref([]);
  const loading = ref(false);

  const loadProjects = async (category) => {
    loading.value = true;

    try {
      const response = await getProjects(category, "manage");

      projects.value = response;
    } catch (error) {
      console.error(error);
    } finally {
      loading.value = false;
    }
  };

  return {
    projects,
    loading,
    loadProjects,
  };
}
