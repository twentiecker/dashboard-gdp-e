<script setup>
import { useFileActions } from "@/composables/useFileActions";
import { ref, watch } from "vue";
import { useRoute } from "vue-router";
import { getFiles } from "@/services/fileService";
import { categoryContent } from "@/constants/categoryContent";
import { getFileType } from "@/utils/fileType";
import Disclaimer from "@/components/Disclaimer.vue";
import ProjectExpansion from "@/components/ProjectExpansion.vue";

const route = useRoute();
const data = ref([]);
const first = ref(0);

const content = ref({ title: "", desc: "" });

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
      desc: "",
    };
    loadFiles();
  },
  { immediate: true },
);

const { downloadFile, viewFile } = useFileActions();

const visible = ref(false);
</script>

<template>
  <div class="app-container">
    <h1>{{ content.title }}</h1>
    <p>{{ content.desc }}</p>
    <Disclaimer
      content="Dokumen ini hanya diperuntukkan bagi internal Direktorat Neraca Pengeluaran dan tidak diperkenankan untuk disebarluaskan kepada pihak eksternal tanpa persetujuan Direktur."
    />
    <Button
      v-if="content.title === 'BRS' || content.title === 'Lapres'"
      label="Projects"
      @click="visible = true"
    />

    <Dialog
      v-model:visible="visible"
      modal
      header="Edit Profile"
      :style="{ width: '75vw' }"
      maximizable
    >
      <template #header>
        <div class="inline-flex items-center justify-center gap-2">
          <h1>Projects</h1>
          <!-- <span class="font-bold whitespace-nowrap">Project</span> -->
        </div>
      </template>
      <!-- <span class="text-surface-500 dark:text-surface-400 block"
        >Pemeriksaan dokumen Laporan Pertumbuhan Ekonomi Indonesia.</span
      > -->
      <p>Pemeriksaan dokumen Laporan Pertumbuhan Ekonomi Indonesia.</p>
      <div class="flex items-center gap-4 mb-4"></div>
      <!-- <div class="flex items-center gap-4 mb-4">
        <label for="username" class="font-semibold w-24">Username</label>
        <InputText id="username" class="flex-auto" autocomplete="off" />
      </div>
      <div class="flex items-center gap-4 mb-2">
        <label for="email" class="font-semibold w-24">Email</label>
        <InputText id="email" class="flex-auto" autocomplete="off" />
      </div> -->
      <ProjectExpansion :category="route.params.category" />
    </Dialog>
    <div class="flex flex-col gap-3">
      <DataTable
        :value="data"
        paginator
        :rows="10"
        :first="first"
        @page="(e) => (first = e.first)"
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
