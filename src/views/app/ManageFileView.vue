<script setup>
import { ref, watch } from "vue";
import { useConfirm } from "primevue/useconfirm";
import { useToast } from "primevue/usetoast";
import {
  getFiles,
  downloadFileUrl,
  viewFileUrl,
  deleteFile,
} from "@/services/fileService";
import { categoryContent } from "@/constants/categoryContent";
import { getFileType } from "@/utils/fileType";

const data = ref([]);
const first = ref(0);

const categories = ref(
  Object.entries(categoryContent).map(([code, value]) => ({
    name: value.title,
    code: code,
  })),
);
const selectedCategory = ref(categories.value[0]);

const loadFiles = async () => {
  try {
    const res = await getFiles(selectedCategory.value.code);
    data.value = res.data;

    // 🔥 reset ke halaman 1
    first.value = 0;
  } catch (err) {
    console.error(err);
  }
};

watch(
  selectedCategory,
  () => {
    loadFiles();
  },
  { immediate: true },
);

const downloadFile = (id) => {
  const link = document.createElement("a");
  link.href = downloadFileUrl(id);
  // link.download = file.original_name;
  link.click();
};

// const viewFile = (id) => {
//   window.open(viewFileUrl(id), "_blank");
// };

const viewFile = (filename) => {
  window.open(viewFileUrl(filename), "_blank");
};

const deleteAction = (id) => {
  return deleteFile(id);
};

const confirm = useConfirm();
const toast = useToast();

const confirmDelete = (id) => {
  confirm.require({
    message: "Do you want to delete this record?",
    header: "Danger Zone",
    icon: "pi pi-info-circle",
    rejectLabel: "Cancel",
    rejectProps: {
      label: "Cancel",
      severity: "secondary",
      outlined: true,
    },
    acceptProps: {
      label: "Delete",
      severity: "danger",
    },
    accept: async () => {
      try {
        await deleteAction(id);

        // update UI
        data.value = data.value.filter((el) => el.id !== id);

        toast.add({
          severity: "info",
          summary: "Confirmed",
          detail: "Record deleted",
          life: 3000,
        });
      } catch (err) {
        console.error(err);

        toast.add({
          severity: "error",
          summary: "Error",
          detail: "Gagal menghapus file",
          life: 3000,
        });
      }
    },
    reject: () => {
      toast.add({
        severity: "info",
        summary: "Confirmed",
        detail: "File tidak jadi dihapus",
        life: 3000,
      });
    },
  });
};
</script>

<template>
  <div class="app-container">
    <h1>Manage File</h1>
    <FloatLabel class="w-full" variant="in">
      <Select
        v-model="selectedCategory"
        inputId="in_label"
        :options="categories"
        optionLabel="name"
        class="w-full"
        variant="filled"
      />
      <label for="in_label">Jenis File</label>
    </FloatLabel>
    <div class="flex flex-col gap-3">
      <DataTable
        :value="data"
        paginator
        :rows="10"
        :first="first"
        @page="(e) => (first = e.first)"
        :sortField="
          selectedCategory.code === 'pengeluaran' ||
          selectedCategory.code === 'produksi'
            ? 'filename'
            : null
        "
        :sortOrder="
          selectedCategory.code === 'pengeluaran' ||
          selectedCategory.code === 'produksi'
            ? -1
            : null
        "
        responsiveLayout="stack"
        breakpoint="768px"
      >
        <Column
          header="FILE NAME"
          field="filename"
          :sortable="
            selectedCategory.code === 'pengeluaran' ||
            selectedCategory.code === 'produksi'
              ? true
              : false
          "
        >
          <template #body="slotProps">
            <div class="flex items-center gap-3">
              <img
                :src="`/icons/${getFileType(slotProps.data.filename)}.png`"
                :alt="getFileType(slotProps.data.filename)"
                class="w-8"
              />
              <p>{{ slotProps.data.filename.split("_")[0] }}</p>
            </div>
          </template>
        </Column>
        <Column field="size" header="SIZE"></Column>
        <Column field="date" header="DATE"></Column>
        <Column>
          <template #header>
            <div class="mx-auto">
              <span class="font-bold">ACTION</span>
            </div>
          </template>
          <template #body="slotProps">
            <div class="flex justify-center gap-3">
              <i
                class="pi pi-download cursor-pointer"
                @click="downloadFile(slotProps.data.id)"
              ></i
              ><i
                v-if="getFileType(slotProps.data.filename) === 'pdf'"
                class="pi pi-eye cursor-pointer"
                @click="viewFile(slotProps.data.filename)"
              ></i>
              <i
                class="pi pi-trash cursor-pointer text-red-500"
                @click="confirmDelete(slotProps.data.id)"
              ></i>
            </div>
          </template>
        </Column>
      </DataTable>
    </div>
    <Toast />
    <ConfirmDialog></ConfirmDialog>
  </div>
</template>
