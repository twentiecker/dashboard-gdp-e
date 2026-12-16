<script setup>
import { ref, watch } from "vue";
import { useConfirm } from "primevue/useconfirm";
import { useToast } from "primevue/usetoast";
import { getUsers, deleteUser, seedUsers } from "@/services/authService";
import { categoryRole } from "@/constants/categoryRole";

const data = ref([]);
const first = ref(0);
const seeding = ref(false);

const categories = ref(
  Object.entries(categoryRole).map(([code, value]) => ({
    name: value.title,
    code: code,
  })),
);
const selectedCategory = ref(categories.value[0]);

const loadUsers = async () => {
  try {
    const res = await getUsers(selectedCategory.value.code);
    data.value = res.data;

    // 🔥 reset ke halaman 1
    first.value = 0;
    return true;
  } catch (err) {
    console.error(err);
    return false;
  }
};

watch(
  selectedCategory,
  () => {
    loadUsers();
  },
  { immediate: true },
);

const deleteAction = (email) => {
  return deleteUser(email);
};

const confirm = useConfirm();
const toast = useToast();

const confirmSeedUsers = () => {
  if (seeding.value) return;

  confirm.require({
    header: "Seed Users",
    message: "Tambahkan akun dari daftar seed? Akun yang sudah ada akan dilewati.",
    rejectProps: { label: "Batal", severity: "secondary", outlined: true },
    acceptProps: { label: "Jalankan seed" },
    accept: async () => {
      if (seeding.value) return;
      seeding.value = true;

      try {
        await seedUsers();
        const reloaded = await loadUsers();
        toast.add({
          severity: reloaded ? "success" : "warn",
          summary: "Seed user selesai",
          detail: reloaded
            ? "Daftar user sudah dimuat ulang."
            : "Daftar user gagal dimuat ulang. Muat ulang halaman untuk melihat hasilnya.",
          life: 4000,
        });
      } catch (error) {
        toast.add({
          severity: "error",
          summary: "Seed user gagal",
          detail: error.response?.status === 403
            ? "Fitur ini hanya tersedia untuk admin aktif."
            : "Seed user belum berhasil. Coba lagi.",
          life: 4000,
        });
      } finally {
        seeding.value = false;
      }
    },
  });
};

const confirmDelete = (email) => {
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
        await deleteAction(email);

        // update UI
        data.value = data.value.filter((el) => el.email !== email);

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
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h1>Manage User</h1>
      <Button
        label="Seed Users"
        icon="pi pi-users"
        :loading="seeding"
        :disabled="seeding"
        @click="confirmSeedUsers"
      />
    </div>
    <FloatLabel class="w-full" variant="in">
      <Select
        v-model="selectedCategory"
        inputId="in_label"
        :options="categories"
        optionLabel="name"
        class="w-full"
        variant="filled"
      />
      <label for="in_label">Jenis User</label>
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
          header="NAME"
          field="name"
          :sortable="
            selectedCategory.code === 'pengeluaran' ||
            selectedCategory.code === 'produksi'
              ? true
              : false
          "
        >
          <template #body="slotProps">
            <div class="flex items-center gap-3">
              <!-- <img
                :src="`/icons/${getFileType(slotProps.data.filename)}.png`"
                :alt="getFileType(slotProps.data.filename)"
                class="w-8"
              /> -->
              <p>{{ slotProps.data.name }}</p>
            </div>
          </template>
        </Column>
        <Column field="email" header="EMAIL"></Column>
        <Column field="role" header="ROLE"></Column>
        <Column>
          <template #header>
            <div class="mx-auto">
              <span class="font-bold">ACTION</span>
            </div>
          </template>
          <template #body="slotProps">
            <div class="flex justify-center gap-3">
              <i
                class="pi pi-trash cursor-pointer text-red-500"
                @click="confirmDelete(slotProps.data.email)"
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
