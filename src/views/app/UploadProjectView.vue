<script setup>
import { reactive, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { useToast } from "primevue/usetoast";
import ProjectUploadDocuments from "@/components/ProjectUploadDocuments.vue";
import { useProject } from "@/composables/useProject";
import { useAuthStore } from "@/stores/auth";
import { createProjectDocumentDraft, projectDocumentIssues } from "@/utils/project";

const router = useRouter();
const auth = useAuthStore();
const toast = useToast();
const { submit, loading } = useProject();
const lapresOnly = ["lapres", "dnp"].includes(auth.user?.role);

const categories = [
  ...(!lapresOnly ? [{ name: "BRS", code: "brs" }] : []),
  { name: "Lapres", code: "lapres" },
];
const form = reactive({ category: lapresOnly ? "lapres" : "", project: "" });
const documents = ref([createProjectDocumentDraft()]);
const feedback = ref(null);
const progress = ref(0);
const saved = ref(false);

watch([() => form.category, () => form.project, documents], () => {
  feedback.value = null;
});

async function save() {
  if (loading.value || saved.value) return;

  const issues = projectDocumentIssues(documents.value);
  if (!categories.some(({ code }) => code === form.category)) {
    issues.unshift({ field: "Kategori", message: "Pilih kategori proyek." });
  }
  if (!form.project.trim()) {
    issues.unshift({ field: "Nama proyek", message: "Nama proyek wajib diisi." });
  }
  if (issues.length) {
    feedback.value = { message: "Periksa kembali data unggahan proyek.", issues };
    return;
  }

  feedback.value = null;
  progress.value = 0;
  const result = await submit(
    { ...form, project: form.project.trim(), documents: documents.value },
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
    detail: "Proyek berhasil dibuat.",
    life: 3000,
  });
  setTimeout(() => router.push({ name: "ManageProject" }), 1500);
}
</script>

<template>
  <div class="app-container">
    <Toast />
    <div class="flex flex-col gap-5">
      <h1 class="text-center">Upload Project</h1>
      <div class="flex flex-wrap gap-5">
        <div class="flex flex-col gap-2">
          <label for="project-category">Kategori</label>
          <Select
            inputId="project-category"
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
          <label for="project-name">Nama proyek</label>
          <InputText id="project-name" v-model="form.project" :disabled="loading || saved" />
        </div>
      </div>
      <Divider />
      <ProjectUploadDocuments
        v-model="documents"
        :disabled="loading || saved"
        :feedback="feedback"
        :progress="loading ? progress : null"
      />
      <Button label="Simpan proyek" :loading="loading" :disabled="saved" @click="save" />
    </div>
  </div>
</template>
