<script setup>
import { ref } from "vue";
import { useToast } from "primevue/usetoast";
import { uploadMonitoringExcel } from "@/services/monitorService";
import { useAuthStore } from "@/stores/auth";

const toast = useToast();
const auth = useAuthStore();

const progress = ref(0);
const response = ref(null);
const error = ref(null);
const maxFileSize = 10 * 1024 * 1024;

/**
 * state
 */
const fileUploadRef = ref(null);
const uploadKey = ref(0);
const loading = ref(false);
const uploadedBy = ref(auth.user.email);

/**
 * reset uploader total
 */
const resetUploader = () => {
  if (fileUploadRef.value) {
    fileUploadRef.value.clear();
  }

  // PrimeVue's clear() leaves the custom upload count unchanged.
  uploadKey.value++;
};

const showUploadError = (message, issues = []) => {
  error.value = { message, issues };
  toast.add({
    severity: "error",
    summary: "Upload gagal",
    detail: message,
    life: 4000,
  });
};

const showRequestError = (err) => {
  const { status, data } = err.response ?? {};
  if (!status) {
    showUploadError(
      "Server tidak dapat dihubungi. Periksa koneksi lalu coba lagi.",
    );
    return;
  }
  if (status >= 500) {
    showUploadError("Server gagal memproses file. Coba lagi.");
    return;
  }

  const { detail } = data ?? {};
  const message =
    detail?.message ||
    (typeof detail === "string" ? detail : data?.message) ||
    (status === 413
      ? "Ukuran file melebihi batas 10 MiB."
      : "Periksa file lalu coba lagi.");
  const issues = detail?.errors ?? data?.errors;
  showUploadError(message, Array.isArray(issues) ? issues : []);
};

const upload = async (event) => {
  response.value = null;
  error.value = null;
  progress.value = 0;

  try {
    const file = event.files?.[0];
    if (!file) {
      showUploadError("Pilih file Excel .xlsx terlebih dahulu.");
      return;
    }
    if (file.size === 0) {
      showUploadError(
        "File kosong. Pilih template Monitoring yang sudah diisi.",
      );
      return;
    }

    loading.value = true;
    const res = await uploadMonitoringExcel({
      file,
      uploaded_by: uploadedBy.value,
      onProgress: (percent) => {
        progress.value = percent;
      },
    });

    if (!Number.isInteger(res?.rows_processed) || res.rows_processed < 1) {
      showUploadError(
        res?.message || "Tidak ada catatan Monitoring yang diproses.",
      );
      return;
    }

    response.value = res;
    toast.add({
      severity: "success",
      summary: "Berhasil",
      detail: `${res.rows_processed} catatan bulanan diproses.`,
      life: 3000,
    });
  } catch (err) {
    showRequestError(err);
  } finally {
    loading.value = false;
    progress.value = 0;
    resetUploader();
  }
};
</script>

<template>
  <div class="app-container">
    <div class="flex justify-center">
      <Toast />

      <div class="flex flex-col gap-5 w-full sm:w-130">
        <div class="flex flex-col items-center">
          <h1>Upload Monitoring</h1>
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

        <!-- Upload -->
        <FileUpload
          :key="uploadKey"
          ref="fileUploadRef"
          mode="advanced"
          name="file"
          accept=".xlsx"
          :maxFileSize="maxFileSize"
          :multiple="false"
          :fileLimit="1"
          invalidFileTypeMessage="{0} harus berformat .xlsx."
          invalidFileSizeMessage="{0} melebihi batas ukuran 10 MiB."
          invalidFileLimitMessage="Pilih satu file untuk setiap upload."
          customUpload
          :auto="false"
          @uploader="upload"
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
                Gunakan template Excel .xlsx, maksimal 10 MiB.
              </p>
            </div>
          </template>
        </FileUpload>

        <div
          v-if="loading"
          class="mt-4 text-sm text-blue-500 font-medium flex items-center gap-2"
        >
          <i class="pi pi-spin pi-spinner" />
          {{
            progress === 100
              ? "Memvalidasi dan menyimpan file..."
              : "Mengunggah file..."
          }}
        </div>

        <ProgressBar v-if="loading && progress > 0" :value="progress" />

        <!-- <div v-if="progress > 0 && !error" class="flex flex-col gap-1">
      <div class="w-full bg-gray-200 rounded-full h-2">
        <div
          class="bg-blue-500 h-2 rounded-full"
          :style="{ width: progress + '%' }"
        ></div>
      </div>
      <p class="text-sm">{{ progress }}%</p>
    </div> -->

        <div v-if="response" class="flex flex-col gap-4">
          <div>
            <p><strong>Nama file</strong> {{ response.filename }}</p>
            <p>
              <strong>Catatan bulanan diproses</strong>
              {{ response.rows_processed }}
            </p>
          </div>
          <!-- Success -->
          <div class="p-3 bg-green-500 rounded">Upload berhasil</div>
        </div>

        <div
          v-if="error"
          class="rounded border border-red-300 bg-red-50 p-3 text-red-900"
          role="alert"
        >
          <p class="font-semibold">{{ error.message }}</p>
          <ul v-if="error.issues.length" class="mt-2 list-disc space-y-1 pl-5">
            <li v-for="(issue, index) in error.issues" :key="index">
              <strong v-if="issue.row || issue.column || issue.field">
                <span v-if="issue.row">Baris {{ issue.row }} </span>
                <span v-if="issue.column"> Kolom {{ issue.column }} </span>
                <span v-if="issue.field">{{ issue.field }} </span>
              </strong>
              {{ issue.message }}
            </li>
          </ul>
        </div>
      </div>
    </div>
  </div>
</template>
