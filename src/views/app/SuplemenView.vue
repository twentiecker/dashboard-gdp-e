<script setup>
import { useFileActions } from "@/composables/useFileActions";
import { ref, onMounted } from "vue";
import { getFiles } from "@/services/fileService";
import { getFileType } from "@/utils/fileType";
import Disclaimer from "@/components/Disclaimer.vue";

const data = ref([]);

const loadFiles = async () => {
  try {
    const res = await getFiles("suplemen");
    data.value = res.data;
  } catch (err) {
    console.error(err);
  }
};

onMounted(loadFiles);

const { downloadFile, viewFile } = useFileActions();
</script>

<template>
  <div class="app-container">
    <h1>Suplemen</h1>
    <p>
      Informasi yang menyajikan data dan indikator pendukung yang memberikan
      gambaran terkini mengenai dinamika perekonomian Indonesia.
    </p>
    <Disclaimer
      content="Dokumen ini hanya diperuntukkan bagi internal Direktorat Neraca Pengeluaran dan tidak diperkenankan untuk disebarluaskan kepada pihak eksternal tanpa persetujuan Direktur."
    />
    <div class="flex flex-col gap-3">
      <DataTable
        :value="data"
        paginator
        :rows="10"
        responsiveLayout="stack"
        breakpoint="768px"
      >
        <Column header="FILE NAME">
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
                @click="downloadFile(slotProps.data.id, slotProps.data.filename)"
              ></i
              ><i
                v-if="getFileType(slotProps.data.filename) === 'pdf'"
                class="pi pi-eye cursor-pointer"
                @click="viewFile(slotProps.data.filename, slotProps.data.id)"
              ></i>
            </div>
          </template>
        </Column>
      </DataTable>
    </div>
  </div>
</template>
