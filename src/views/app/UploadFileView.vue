<script setup>
import { ref, computed } from "vue";
import { useToast } from "primevue/usetoast";
import { uploadFile } from "@/services/fileService";
import { categoryContent } from "@/constants/categoryContent";
import { useAuthStore } from "@/stores/auth";

const toast = useToast();
const auth = useAuthStore();
const uploadedBy = ref(auth.user.email);

const selectedCategory = ref(null);
const categoryRequired = ref(false);

const category = ref(
  Object.entries(categoryContent).map(([code, value]) => ({
    name: value.title,
    code: code,
  })),
);

const date = ref();
const formattedDate = computed(() => {
  if (!date.value) return "";

  const d = date.value;

  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = d.getFullYear();

  return `${day}${month}${year}`;
});

const progress = ref(0);
const response = ref(null);
const error = ref(null);

const handleFileChange = (e) => {
  file.value = e.target.files[0];
};

/**
 * state
 */
const uploadKey = ref(0);
const loading = ref(false);

/**
 * reset uploader total
 */
const resetUploader = () => {
  // Remount to reset PrimeVue's custom upload count, which survives clear().
  uploadKey.value++;
};

const upload = async (event) => {
  response.value = null;
  error.value = null;

  const file = event.files?.[0];

  if (!file) {
    toast.add({
      severity: "warn",
      summary: "Warning",
      detail: "Pilih file terlebih dahulu",
      life: 3000,
    });
    return;
  }

  const categoryCode = selectedCategory.value?.code;
  categoryRequired.value = !categoryCode;
  if (categoryRequired.value) return;

  loading.value = true;
  try {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("jenis_file", categoryCode);
    formData.append("tanggal_rilis", formattedDate.value);

    const res = await uploadFile(formData, (percent) => {
      progress.value = percent;
    });

    response.value = res.data;

    toast.add({
      severity: "success",
      summary: "Berhasil",
      detail: "Upload berhasil",
      life: 3000,
    });

    resetUploader();
    error.value = null;
  } catch (err) {
    toast.add({
      severity: "error",
      summary: "Gagal",
      detail:
        err.response?.data?.detail ||
        err.response?.data?.message ||
        "Upload gagal",
      life: 4000,
    });
  } finally {
    loading.value = false;
  }
};
</script>

<template>
  <div class="app-container">
    <div class="flex justify-center">
      <Toast />

      <div class="flex flex-col gap-5 w-full sm:w-130">
        <div class="flex flex-col items-center">
          <h1>Upload File</h1>
        </div>

        <!-- Input Uploaded By -->
        <div class="flex flex-col gap-2">
          <label class="font-semibold">Uploaded By</label>
          <InputText
            disabled
            v-model="uploadedBy"
            placeholder="Masukkan nama uploader"
            class="w-full"
          />
        </div>

        <div class="flex flex-col gap-2">
          <label for="upload-file-category" class="font-medium">Jenis File</label>
          <Select
            v-model="selectedCategory"
            inputId="upload-file-category"
            :options="category"
            :invalid="categoryRequired"
            optionLabel="name"
            class="w-full"
            placeholder="Select a Category"
            @change="categoryRequired = false"
          />
          <small v-if="categoryRequired" class="text-red-500" role="alert">
            Pilih Jenis File terlebih dahulu.
          </small>
        </div>

        <div class="flex flex-col gap-2">
          <label class="font-medium">Tanggal Rilis</label>
          <DatePicker
            v-model="date"
            dateFormat="dd/mm/yy"
            showIcon
            fluid
            iconDisplay="input"
            placeholder="Date"
          />
        </div>

        <FileUpload
          :key="uploadKey"
          mode="advanced"
          name="file"
          accept=".xlsx,.xls,.pdf,.doc,.docx,.ppt,.pptx"
          :multiple="false"
          :fileLimit="1"
          customUpload
          :auto="false"
          @uploader="upload"
          @clear="resetUploader"
          @remove="resetUploader"
          chooseLabel="Pilih File"
          uploadLabel="Upload"
          cancelLabel="Batal"
          :disabled="loading"
        >
          <template #empty>
            <div class="flex flex-col items-center justify-center py-8">
              <i
                class="pi pi-cloud-upload text-5xl text-surface-400 border rounded-full p-6"
              />
              <p class="mt-4 text-sm text-surface-500">
                Drag & drop file ke sini
              </p>
              <p class="text-xs text-surface-400 mt-1">
                Excel / PDF / Word / PowerPoint
              </p>
            </div>
          </template>
        </FileUpload>
      </div>
    </div>

    <ProgressBar v-if="progress > 0 && !error" :value="progress" />

    <div v-if="response" class="flex flex-col gap-4">
      <div>
        <p><strong>Filename:</strong> {{ response.filename }}</p>
        <p><strong>Path:</strong> {{ response.file_path }}</p>
        <p><strong>Jenis File:</strong> {{ response.jenis_file }}</p>
        <p><strong>Size:</strong> {{ response.size }} bytes</p>
      </div>
      <div class="p-3 bg-green-500 rounded">Upload berhasil</div>
    </div>

    <div v-if="error" class="p-3 bg-red-500 rounded">
      {{ error }}
    </div>
  </div>
</template>
