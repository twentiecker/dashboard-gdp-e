<script setup>
import { ref, onMounted } from "vue";
import { useToast } from "primevue/usetoast";
import { useRouter } from "vue-router";
import { formatDate } from "@/utils/format";
import { useProjectStore } from "../stores/useProject";

const useProject = useProjectStore();

const props = defineProps({
  category: String,
});

const router = useRouter();

const goToAnnotator = (category, documentId) => {
  router.push({
    name: "Annotator",
    params: {
      category,
      documentId,
    },
  });
};

const first = ref(0);
const expandedRows = ref({});

onMounted(() => {
  useProject.fetchProjects(props.category);
});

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
  expandedRows.value = useProject.projects.reduce(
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
  <DataTable
    v-model:expandedRows="expandedRows"
    :value="useProject.projects"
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

    <template #expansion="projectSlot">
      <div class="px-4">
        <DataTable :value="projectSlot.data.documents">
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
              <div class="flex justify-center">
                <Button
                  icon="pi pi-pen-to-square"
                  @click="
                    goToAnnotator(
                      projectSlot.data.category,
                      documentSlot.data.id,
                    )
                  "
                  size="small"
                />
              </div>
            </template>
          </Column>
        </DataTable>
      </div>
    </template>
  </DataTable>
  <Toast />
</template>
