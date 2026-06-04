<script setup>
import { ref, watch } from "vue";
import { useRoute } from "vue-router";
import { getFiles, downloadFileUrl, viewFileUrl } from "@/services/fileService";
import { getFileType } from "@/utils/fileType";
import { categoryContent } from "@/constants/categoryContent";
import Disclaimer from "@/components/Disclaimer.vue";

const route = useRoute();
const data = ref([]);
const first = ref(0);

const content = ref({ title: "" });

const loadFiles = async () => {
  try {
    const res = await getFiles(route.params.category);
    data.value = res.data;

    // 🔥 reset ke halaman 1
    first.value = 0;
  } catch (err) {
    console.error(err);
  }
};

watch(
  () => route.params.category,
  (val) => {
    content.value = categoryContent[val] || {
      title: "Tidak ditemukan",
    };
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
</script>

<template>
  <div class="app-container">
    <h1>{{ content.title }}</h1>
    <Disclaimer
      content="Dokumen ini hanya diperuntukkan bagi internal Direktorat Neraca Pengeluaran dan tidak diperkenankan untuk disebarluaskan kepada pihak eksternal tanpa persetujuan Direktur."
    />
    <div class="flex flex-col gap-3">
      <DataTable
        :value="data"
        paginator
        :rows="10"
        :first="first"
        @page="(e) => (first = e.first)"
        sortField="filename"
        :sortOrder="-1"
        responsiveLayout="stack"
        breakpoint="768px"
      >
        <Column header="FILE NAME" field="filename" sortable>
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
            </div>
          </template>
        </Column>
      </DataTable>
    </div>
  </div>
</template>
