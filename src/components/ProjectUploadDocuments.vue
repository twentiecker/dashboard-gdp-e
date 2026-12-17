<script setup>
import {
  createProjectDocumentDraft,
  MAX_PROJECT_DOCUMENTS,
  projectPdfError,
} from "@/utils/project";

const documents = defineModel({ type: Array, required: true });
const props = defineProps({
  disabled: Boolean,
  feedback: { type: Object, default: null },
  progress: { type: Number, default: null },
});

function addDocument() {
  if (!props.disabled && documents.value.length < MAX_PROJECT_DOCUMENTS) {
    documents.value = [...documents.value, createProjectDocumentDraft()];
  }
}

function removeDocument(id) {
  if (!props.disabled && documents.value.length > 1) {
    documents.value = documents.value.filter((document) => document.id !== id);
  }
}

function updateDocument(id, changes) {
  documents.value = documents.value.map((document) =>
    document.id === id ? { ...document, ...changes } : document,
  );
}

function selectFile(event, id) {
  const file = event.target.files?.[0];
  if (!file || props.disabled) return;

  const fileError = projectPdfError(file);
  updateDocument(id, { file: fileError ? null : file, fileError });
  event.target.value = "";
}

function documentIssues(number) {
  return props.feedback?.issues?.filter((issue) => issue.document === number) ?? [];
}
</script>

<template>
  <div class="flex items-center justify-between gap-3">
    <div>
      <h3>Dokumen</h3>
      <p class="text-sm text-surface-500">
        {{ documents.length }} dari {{ MAX_PROJECT_DOCUMENTS }} dokumen PDF
      </p>
    </div>
    <Button
      icon="pi pi-plus"
      label="Tambah"
      size="small"
      :disabled="disabled || documents.length >= MAX_PROJECT_DOCUMENTS"
      @click="addDocument"
    />
  </div>

  <div v-if="feedback" role="alert" class="rounded border border-red-300 p-3 text-red-700 dark:text-red-300">
    <p>{{ feedback.message }}</p>
    <p v-for="(issue, index) in feedback.issues.filter((item) => !item.document)" :key="index">
      <strong v-if="issue.field">{{ issue.field }} </strong>{{ issue.message }}
    </p>
  </div>

  <DataTable :value="documents" dataKey="id">
    <Column header="Judul dokumen">
      <template #body="{ data, index }">
        <InputText
          :model-value="data.document"
          :aria-label="`Judul dokumen ${index + 1}`"
          :disabled="disabled"
          @update:model-value="updateDocument(data.id, { document: $event })"
        />
      </template>
    </Column>
    <Column header="File PDF">
      <template #body="{ data, index }">
        <div class="flex flex-col gap-1">
          <input
            type="file"
            accept=".pdf"
            class="block w-full text-sm"
            :aria-label="`Pilih file untuk dokumen ${index + 1}`"
            :disabled="disabled"
            @change="selectFile($event, data.id)"
          />
          <p v-if="data.file" class="text-sm">{{ data.file.name }}</p>
          <ul v-if="documentIssues(index + 1).length" class="text-sm text-red-700 dark:text-red-300">
            <li v-for="(issue, issueIndex) in documentIssues(index + 1)" :key="issueIndex">
              Dokumen {{ index + 1 }}
              <span v-if="issue.filename">({{ issue.filename }})</span>
              {{ issue.message }}
            </li>
          </ul>
          <p v-else-if="data.fileError" role="alert" class="text-sm text-red-700 dark:text-red-300">
            {{ data.fileError }}
          </p>
        </div>
      </template>
    </Column>
    <Column>
      <template #body="{ data, index }">
        <Button
          icon="pi pi-trash"
          severity="danger"
          :aria-label="`Hapus dokumen ${index + 1}`"
          :disabled="disabled || documents.length === 1"
          @click="removeDocument(data.id)"
        />
      </template>
    </Column>
  </DataTable>

  <ProgressBar
    v-if="progress !== null"
    :value="progress"
    aria-label="Progres unggah dokumen proyek"
  />
</template>
