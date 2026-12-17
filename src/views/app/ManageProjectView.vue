<script setup>
import { ref, onMounted, watch } from "vue";
import { useToast } from "primevue/usetoast";
import { useAuthStore } from "../../stores/auth";
import { formatDate } from "@/utils/format";
import { useProjectList } from "../../composables/useProjectList";
import { useProjectActions } from "../../composables/useProjectActions";
import { useUpdateProject } from "@/composables/useProject";
import ProjectMemberDialog from "../../components/ProjectMemberDialog.vue";

const authStore = useAuthStore();
const toast = useToast();

const { projects, loading: loadingProject, loadProjects } = useProjectList();

const categories = ref([
  ...(!["lapres", "dnp"].includes(authStore.user?.role) ? [{ name: "BRS", code: "brs" }] : []),
  { name: "Lapres", code: "lapres" },
]);

const selectedCategory = ref(categories.value[0]);
const projectList = projects;

const editVisible = ref(false);
const editForm = ref({ id: "", project: "", category: "" });
const { submit: submitEdit, loading: savingEdit } = useUpdateProject();

function openEdit(project) {
  editForm.value = { id: project.id, project: project.project, category: project.category };
  editVisible.value = true;
}

async function saveEdit() {
  const { id, project, category } = editForm.value;
  if (!project.trim() || savingEdit.value) return;
  const result = await submitEdit({ project: project.trim(), category }, id);
  if (!result.success) {
    toast.add({ severity: "error", summary: "Project gagal diubah", detail: result.message, life: 4000 });
    return;
  }
  editVisible.value = false;
  await loadProjects(selectedCategory.value.code);
}

onMounted(() => {
  loadProjects(selectedCategory.value.code);
});

watch(
  () => selectedCategory.value.code,
  (category) => {
    loadProjects(category);
  },
);

const {
  deleteProject,
  loadingDeleteProject,
  deleteDocument,
  loadingDeleteDocument,
  finishDocument,
  loadingFinishDocument,
} = useProjectActions(() => loadProjects(selectedCategory.value.code));

const first = ref(0);
const expandedRows = ref({});

const showMemberDialog = ref(false);
const selectedProject = ref(null);

const openMemberDialog = (project) => {
  selectedProject.value = project;
  showMemberDialog.value = true;
};

const refreshProjects = async () => {
  const projectId = selectedProject.value?.id;

  await loadProjects(selectedCategory.value.code);

  if (!projectId) {
    return;
  }

  // Cari ulang project yang sedang dibuka
  selectedProject.value =
    projectList.value.find((project) => project.id === projectId) ?? null;
};

const onRowExpand = (event) => {
  // toast.add({
  //   severity: "info",
  //   summary: "Product Expanded",
  //   detail: event.data.project,
  //   life: 3000,
  // });
};

const onRowCollapse = (event) => {
  // toast.add({
  //   severity: "success",
  //   summary: "Product Collapsed",
  //   detail: event.data.project,
  //   life: 3000,
  // });
};

const expandAll = () => {
  expandedRows.value = projectList.value.reduce(
    (acc, p) => (acc[p.id] = true) && acc,
    {},
  );
};

const collapseAll = () => {
  expandedRows.value = null;
};

const getOrderSeverity = (order) => {
  switch (order.status) {
    case "NEW":
      return "info";

    case "ON_PROGRESS":
      return "warn";

    case "FINISHED":
      return "success";

    default:
      return "null";
  }
};

const getStatus = (order) => {
  switch (order.status) {
    case "NEW":
      return "New";

    case "ON_PROGRESS":
      return "On Progress";

    case "FINISHED":
      return "Finished";

    default:
      return "null";
  }
};
</script>

<template>
  <div class="app-container">
    <h1>Manage Project</h1>
    <FloatLabel class="w-full" variant="in">
      <Select
        v-model="selectedCategory"
        inputId="in_label"
        :options="categories"
        optionLabel="name"
        class="w-full"
        variant="filled"
      />
      <label for="in_label">Kategori Project</label>
    </FloatLabel>
    <DataTable
      v-model:expandedRows="expandedRows"
      :value="projectList"
      paginator
      :rows="4"
      :first="first"
      @page="(e) => (first = e.first)"
      dataKey="id"
      @rowExpand="onRowExpand"
      @rowCollapse="onRowCollapse"
      responsiveLayout="stack"
      breakpoint="768px"
    >
      <template #header>
        <div class="flex flex-wrap justify-end gap-2">
          <Button
            variant="text"
            icon="pi pi-plus"
            label="Expand All"
            @click="expandAll"
          />
          <Button
            variant="text"
            icon="pi pi-minus"
            label="Collapse All"
            @click="collapseAll"
          />
        </div>
      </template>
      <Column expander style="width: 5rem" />
      <Column field="project" header="PROJECT NAME"></Column>
      <Column field="date" header="PROJECT DATE">
        <template #body="slotProps">
          {{ formatDate(slotProps.data.date) }}
        </template>
      </Column>
      <Column header="CREATED BY">
        <template #body="slotProps">
          <Tag :value="slotProps.data.createdBy" severity="info" />
        </template>
      </Column>
      <Column header="ACTION">
        <template #body="slotProps">
          <div
            v-if="authStore.isAdmin || authStore.user?.id === slotProps.data.creatorId"
            class="flex gap-2"
          >
            <Button
              v-if="authStore.user?.id === slotProps.data.creatorId"
              icon="pi pi-users"
              size="small"
              severity="info"
              v-tooltip.top="'Manage Members'"
              @click="openMemberDialog(slotProps.data)"
            />

            <Button
              icon="pi pi-pencil"
              size="small"
              aria-label="Edit project"
              @click="openEdit(slotProps.data)"
            />
            <Button
              icon="pi pi-trash"
              @click="deleteProject(slotProps.data)"
              size="small"
              severity="danger"
              :loading="loadingDeleteProject"
            />
          </div>
        </template>
      </Column>

      <template #expansion="projectSlot">
        <div class="px-4">
          <DataTable :value="projectSlot.data.documents">
            <!-- <Column field="id" header="Id" sortable></Column> -->
            <Column field="document" header="DOCUMENT" sortable>
              <template #body="documentSlot">
                <div class="flex items-center gap-3">
                  <img src="/icons/pdf.png" class="w-8" />
                  <p>{{ documentSlot.data.document }}</p>
                </div>
              </template>
            </Column>
            <Column field="date" header="DATE" sortable>
              <template #body="documentSlot">
                {{ formatDate(documentSlot.data.date) }}
              </template></Column
            >
            <Column field="status" header="STATUS" sortable>
              <template #body="documentSlot">
                <Tag
                  :value="getStatus(documentSlot.data)"
                  :severity="getOrderSeverity(documentSlot.data)"
                />
              </template>
            </Column>
            <Column headerStyle="width:4rem" header="ACTION">
              <template #body="documentSlot">
                <div
                  v-if="authStore.user?.id === documentSlot.data.creatorId"
                  class="flex justify-center gap-2"
                >
                  <Button
                    v-if="documentSlot.data.status !== 'FINISHED'"
                    icon="pi pi-check"
                    @click="finishDocument(documentSlot.data.documentId)"
                    size="small"
                    :loading="loadingFinishDocument"
                  />
                  <Button
                    icon="pi pi-trash"
                    @click="deleteDocument(projectSlot.data, documentSlot.data)"
                    size="small"
                    severity="danger"
                    :loading="loadingDeleteDocument"
                  />
                </div>
              </template>
            </Column>
          </DataTable>
        </div>
      </template>
    </DataTable>

    <ProjectMemberDialog
      v-if="selectedProject"
      v-model:visible="showMemberDialog"
      :project="selectedProject"
      @updated="refreshProjects"
    />

    <Dialog v-model:visible="editVisible" modal header="Edit project">
      <form class="flex flex-col gap-3" @submit.prevent="saveEdit">
        <label for="edit-project-name">Nama project</label>
        <InputText id="edit-project-name" v-model="editForm.project" required />
        <label for="edit-project-category">Kategori</label>
        <Select
          inputId="edit-project-category"
          v-model="editForm.category"
          :options="categories"
          optionLabel="name"
          optionValue="code"
        />
        <Button type="submit" label="Simpan" :loading="savingEdit" />
      </form>
    </Dialog>
    <Toast />
    <div class="w-[50%]">
      <ConfirmDialog group="templating">
        <template #container="{ message, acceptCallback, rejectCallback }">
          <div
            class="flex flex-col items-center p-8 bg-surface-0 dark:bg-surface-900 rounded w-full md:w-150"
          >
            <div
              class="rounded-full bg-primary text-primary-contrast inline-flex justify-center items-center h-24 w-24 -mt-20"
            >
              <i :class="message.icon" class="!text-4xl"></i>
            </div>
            <span class="font-bold text-2xl block mb-2 mt-6">{{
              message.header
            }}</span>
            <p class="mb-0">{{ message.message }}</p>
            <div class="flex items-center gap-2 mt-6">
              <Button
                :label="message.acceptLabel"
                @click="acceptCallback"
              ></Button>
              <Button
                :label="message.rejectLabel"
                variant="outlined"
                :class="message.acceptClass"
                @click="rejectCallback"
              ></Button>
            </div>
          </div>
        </template>
      </ConfirmDialog>
    </div>
  </div>
</template>
