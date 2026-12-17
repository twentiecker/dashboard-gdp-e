<script setup>
import { computed, ref, watch } from "vue";
import { getProjectMemberError, useProjectMembers } from "@/composables/useProjectMembers";

const props = defineProps({
  visible: {
    type: Boolean,
    default: false,
  },
  project: {
    type: Object,
    required: true,
  },
});

const emit = defineEmits(["update:visible", "updated"]);

const {
  searchResults,
  searchError,
  hasSearched,
  loadingSearch,
  loadingAdd,
  loadingDelete,
  searchProjectMembers,
  addMember,
  removeMember,
  clearSearch,
} = useProjectMembers();

const searchKeyword = ref("");
const memberError = ref("");

/**
 * Local copy member.
 *
 * Kita pakai local copy supaya UI dialog langsung berubah
 * setelah add/delete tanpa harus menunggu parent reload.
 */
const members = ref([]);

/**
 * Sinkronisasi members ketika project yang dipilih berubah
 * atau dialog dibuka.
 */
watch(
  () => props.project,
  (project) => {
    if (project) {
      members.value = [...(project.members ?? [])];
    }
  },
  {
    immediate: true,
  },
);

/**
 * Reset ketika dialog ditutup.
 */
watch(
  () => props.visible,
  (visible) => {
    if (!visible) {
      resetDialog();
    }
  },
);

const resetDialog = () => {
  searchKeyword.value = "";
  memberError.value = "";
  clearSearch();
};

watch(() => props.project?.id, resetDialog);
watch(searchKeyword, clearSearch);

/**
 * Search user.
 */
const handleSearch = async () => {
  await searchProjectMembers(props.project?.id, searchKeyword.value);
};

/**
 * Cek apakah user sudah menjadi member.
 *
 * Ini sebenarnya sudah dicegah backend,
 * tapi kita juga cegah dari sisi UI.
 */
const isAlreadyMember = (userId) => {
  return members.value.some((member) => member.userId === userId);
};
const candidates = computed(() =>
  searchResults.value.filter((user) => !isAlreadyMember(user.id)),
);

/**
 * Add member.
 */
const handleAddMember = async (user) => {
  if (loadingAdd.value || loadingDelete.value || isAlreadyMember(user.id)) return;

  const projectId = props.project.id;
  memberError.value = "";
  try {
    const newMember = await addMember(projectId, user.id);
    if (props.project?.id !== projectId) return;

    /**
     * Response backend:
     *
     * {
     *   id,
     *   user_id,
     *   name,
     *   email
     * }
     */
    members.value.push({
      id: newMember.id,
      userId: newMember.user_id,
      name: newMember.name,
      email: newMember.email,
    });

    /**
     * Hilangkan user dari hasil search.
     */
    searchResults.value = searchResults.value.filter(
      (item) => item.id !== user.id,
    );

    emit("updated");
  } catch (error) {
    if (props.visible && props.project?.id === projectId) {
      memberError.value = getProjectMemberError(error, "Gagal menambahkan anggota.");
    }
  }
};

/**
 * Remove member.
 */
const handleRemoveMember = async (member) => {
  if (loadingAdd.value || loadingDelete.value) return;

  const projectId = props.project.id;
  memberError.value = "";
  try {
    await removeMember(projectId, member.userId);
    if (props.project?.id !== projectId) return;

    members.value = members.value.filter(
      (item) => item.userId !== member.userId,
    );

    emit("updated");
  } catch (error) {
    if (props.visible && props.project?.id === projectId) {
      memberError.value = getProjectMemberError(error, "Gagal menghapus anggota.");
    }
  }
};

/**
 * Tutup dialog.
 */
const closeDialog = () => {
  emit("update:visible", false);
};
</script>

<template>
  <Dialog
    :visible="visible"
    modal
    :header="`Manage Member - ${project.project}`"
    :style="{ width: '600px' }"
    :breakpoints="{ '768px': '90vw', '640px': '95vw' }"
    @update:visible="emit('update:visible', $event)"
  >
    <div class="flex flex-col gap-6">
      <p v-if="memberError" class="text-red-600 dark:text-red-400" role="alert">
        {{ memberError }}
      </p>
      <!-- ============================= -->
      <!-- CURRENT MEMBERS -->
      <!-- ============================= -->
      <section>
        <div class="flex items-center justify-between mb-3">
          <div>
            <h3 class="font-semibold text-lg">Project Members</h3>

            <p class="text-sm text-gray-500">
              {{ members.length }} member
              <span v-if="members.length !== 1">s</span>
            </p>
          </div>
        </div>

        <div
          v-if="members.length === 0"
          class="border border-dashed rounded-lg p-6 text-center text-gray-500"
        >
          Belum ada member project.
        </div>

        <div v-else class="border rounded-lg divide-y">
          <div
            v-for="member in members"
            :key="member.id"
            class="flex items-center justify-between gap-3 p-3"
          >
            <!-- USER INFO -->
            <div class="flex items-center gap-3 min-w-0">
              <div
                class="flex items-center justify-center w-9 h-9 rounded-full bg-primary/10 text-primary shrink-0"
              >
                <i class="pi pi-user" />
              </div>

              <div class="min-w-0">
                <div class="font-medium truncate">
                  {{ member.name }}
                </div>

                <div class="text-sm text-gray-500 truncate">
                  {{ member.email }}
                </div>
              </div>
            </div>

            <!-- OWNER / DELETE -->
            <div class="shrink-0">
              <!-- Owner -->
              <Tag
                v-if="member.userId === project.creatorId"
                value="Owner"
                severity="info"
              />

              <!-- Member -->
              <Button
                v-else
                icon="pi pi-trash"
                severity="danger"
                text
                rounded
                size="small"
                :loading="loadingDelete"
                :disabled="loadingAdd"
                @click="handleRemoveMember(member)"
                v-tooltip.top="'Remove member'"
              />
            </div>
          </div>
        </div>
      </section>

      <!-- ============================= -->
      <!-- ADD MEMBER -->
      <!-- ============================= -->
      <section>
        <div class="mb-3">
          <h3 class="font-semibold text-lg">Add Member</h3>

          <p class="text-sm text-gray-500">
            Cari user berdasarkan nama atau email.
          </p>
        </div>

        <!-- SEARCH -->
        <div class="flex gap-2">
          <IconField class="flex-1">
            <InputIcon class="pi pi-search" />

            <InputText
              v-model="searchKeyword"
              placeholder="Cari nama atau email..."
              class="w-full"
              @keyup.enter="handleSearch"
            />
          </IconField>

          <Button
            icon="pi pi-search"
            label="Cari"
            :loading="loadingSearch"
            :disabled="searchKeyword.trim().length < 2"
            @click="handleSearch"
          />
        </div>

        <small class="text-gray-500 block mt-2"> Minimal 2 karakter. </small>

        <!-- SEARCH LOADING -->
        <div v-if="loadingSearch" class="flex justify-center py-6">
          <ProgressSpinner style="width: 30px; height: 30px" strokeWidth="5" />
        </div>
        <p v-else-if="searchError" class="mt-4 text-red-600 dark:text-red-400" role="alert">
          {{ searchError }}
        </p>

        <!-- SEARCH RESULTS -->
        <div
          v-else-if="candidates.length > 0"
          class="border rounded-lg divide-y mt-4"
        >
          <div
            v-for="user in candidates"
            :key="user.id"
            class="flex items-center justify-between gap-3 p-3"
          >
            <!-- USER -->
            <div class="flex items-center gap-3 min-w-0">
              <div
                class="flex items-center justify-center w-9 h-9 rounded-full bg-gray-100 shrink-0"
              >
                <i class="pi pi-user text-gray-500" />
              </div>

              <div class="min-w-0">
                <div class="font-medium truncate">
                  {{ user.name }}
                </div>

                <div class="text-sm text-gray-500 truncate">
                  {{ user.email }}
                </div>
              </div>
            </div>

            <!-- ADD -->
            <Button
              icon="pi pi-plus"
              label="Add"
              size="small"
              :loading="loadingAdd"
              :disabled="loadingDelete"
              @click="handleAddMember(user)"
            />
          </div>
        </div>

        <!-- NO RESULT -->
        <div
          v-else-if="hasSearched"
          class="border border-dashed rounded-lg p-6 text-center text-gray-500 mt-4"
        >
          <i class="pi pi-user-minus text-2xl mb-2" />

          <div>Tidak ada akun yang bisa ditambahkan.</div>
        </div>
      </section>
    </div>

    <!-- FOOTER -->
    <template #footer>
      <Button label="Tutup" severity="secondary" @click="closeDialog" />
    </template>
  </Dialog>
</template>
