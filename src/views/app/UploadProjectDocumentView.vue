<script setup>
import { reactive, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { useToast } from "primevue/usetoast";
import ProjectUploadDocuments from "@/components/ProjectUploadDocuments.vue";
import { useProjectDocument } from "@/composables/useProject";
import { getProjects } from "@/services/projectService";
import { useAuthStore } from "@/stores/auth";
import { createProjectDocumentDraft, projectDocumentIssues } from "@/utils/project";

const router = useRouter();
const auth = useAuthStore();
const toast = useToast();
const { submit, loading } = useProjectDocument();
const lapresOnly = ["lapres", "dnp"].includes(auth.user?.role);

const categories = [
  ...(!lapresOnly ? [{ name: "BRS", code: "brs" }] : []),
  { name: "Lapres", code: "lapres" },
];
const form = reactive({ category: lapresOnly ? "lapres" : "", project: "" });
const documents = ref([createProjectDocumentDraft()]);
const projects = ref([]);
const loadingProjects = ref(false);
const projectLoadError = ref("");
const feedback = ref(null);
const progress = ref(0);
const saved = ref(false);

watch(
  () => form.category,
  async (category, _previous, onCleanup) => {
    form.project = "";
    projects.value = [];
    projectLoadError.value = "";
    loadingProjects.value = Boolean(category);
    if (!category) return;

    let current = true;
    onCleanup(() => { current = false; });
    try {
      const response = await getProjects(category);
      if (current) {
        projects.value = response.map(({ project, id }) => ({ name: project, id }));
      }
    } catch {
      if (current) projectLoadError.value = "Gagal memuat proyek untuk kategori ini.";
    } finally {
      if (current) loadingProjects.value = false;
    }
  },
  { immediate: true },
);

watch([() => form.category, () => form.project, documents], () => {
  feedback.value = null;
});

async function save() {
  if (loading.value || loadingProjects.value || saved.value) return;

  const issues = projectDocumentIssues(documents.value);
  if (!categories.some(({ code }) => code === form.category)) {
    issues.unshift({ field: "Kategori", message: "Pilih kategori proyek." });
  }
  if (!projects.value.some(({ id }) => id === form.project)) {
    issues.unshift({ field: "Proyek", message: "Pilih proyek dari kategori yang aktif." });
  }
  if (issues.length) {
    feedback.value = { message: "Periksa kembali data unggahan proyek.", issues };
    return;
  }

  feedback.value = null;
  progress.value = 0;
  const result = await submit(
    documents.value,
    form.project,
    ({ progress: fraction }) => { progress.value = Math.round((fraction ?? 0) * 100); },
  );
  if (!result.success) {
    feedback.value = { message: result.message, issues: result.issues };
    return;
  }

  saved.value = true;
  toast.add({
    severity: "success",
    summary: "Berhasil",
    detail: "Dokumen berhasil ditambahkan ke proyek.",
    life: 3000,
  });
  setTimeout(() => router.push({ name: "ManageProject" }), 1500);
}
</script>

<template>
  <div class="app-container">
    <Toast />
    <div class="flex flex-col gap-5">
      <h1 class="text-center">Upload Project Document</h1>
      <div class="flex flex-wrap gap-5">
        <div class="flex flex-col gap-2">
          <label for="document-category">Kategori</label>
          <Select
            inputId="document-category"
            v-model="form.category"
            :options="categories"
            optionLabel="name"
            optionValue="code"
            placeholder="Pilih kategori"
            class="w-full md:w-56"
            :disabled="loading || saved"
          />
        </div>
        <div class="flex flex-col gap-2">
          <label for="document-project">Proyek</label>
          <Select
            inputId="document-project"
            v-model="form.project"
            :options="projects"
            optionLabel="name"
            optionValue="id"
            placeholder="Pilih proyek"
            class="w-full md:w-56"
            :loading="loadingProjects"
            :disabled="!form.category || loadingProjects || loading || saved"
          />
        </div>
      </div>
      <p v-if="projectLoadError" class="text-red-700 dark:text-red-300" role="alert">
        {{ projectLoadError }}
      </p>
      <Divider />
      <ProjectUploadDocuments
        v-model="documents"
        :disabled="loading || saved"
        :feedback="feedback"
        :progress="loading ? progress : null"
      />
      <Button
        label="Simpan dokumen"
        :loading="loading"
        :disabled="loadingProjects || saved"
        @click="save"
      />
    </div>
  </div>
</template>
