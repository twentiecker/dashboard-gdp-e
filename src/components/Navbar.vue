<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from "vue";
import { useRouter } from "vue-router";
import { useToast } from "primevue/usetoast";
import { useAuthStore } from "@/stores/auth";

const router = useRouter();
const auth = useAuthStore();
const toast = useToast();

// =======================================================
// ========================= MENU ========================
// =======================================================
// const items = computed(() => {
//   const menus = [];
//   const role = auth.user?.role;

//   // ===== ROLE DNPENG =====
//   // Hanya bisa lihat: Insight Ekonomi, Suplemen, Materi
//   if (role === "dnpeng") {
//     menus.push(
//       {
//         label: "Beranda",
//         icon: "pi pi-home",
//         command: () => router.push({ name: "Home" }),
//       },
//       {
//         label: "Monitoring",
//         icon: "pi pi-desktop",
//         command: () => router.push({ name: "Monitoring" }),
//       },
//       {
//         label: "Insight Ekonomi",
//         icon: "pi pi-chart-line",
//         items: [
//           { label: "Lembaga Internasional", route: "/insight/intl" },
//           { label: "BCA", route: "/insight/bca" },
//           { label: "DJSEF", route: "/insight/djsef" },
//           { label: "BRI", route: "/insight/bri" },
//           { label: "LPS", route: "/insight/lps" },
//           { label: "INDEF", route: "/insight/indef" },
//           { label: "Danamon", route: "/insight/danamon" },
//           { label: "Mandiri", route: "/insight/mandiri" },
//           { label: "Pefindo", route: "/insight/pefindo" },
//           { label: "Kemenko", route: "/insight/kemenko" },
//           { label: "Kemenkeu", route: "/insight/kemenkeu" },
//           { label: "Bank Indonesia", route: "/insight/bi" },
//           { label: "Samuel Sekuritas Indonesia", route: "/insight/samuel" },
//         ],
//       },
//       {
//         label: "Suplemen",
//         icon: "pi pi-paperclip",
//         command: () => router.push({ name: "Suplemen" }),
//       },
//       {
//         label: "Materi",
//         icon: "pi pi-book",
//         items: [
//           { label: "Vicon", route: "/materi/vicon" },
//           { label: "Rapat SM", route: "/materi/rapat" },
//           { label: "Paparan Pimpinan", route: "/materi/paparan" },
//           { label: "BRS", route: "/materi/brs" },
//           { label: "Lapres", route: "/materi/lapres" },
//         ],
//       },
//     );

//     return menus;
//   }

//   // ===== MENU DEFAULT =====
//   menus.push(
//     {
//       label: "Beranda",
//       icon: "pi pi-home",
//       command: () => router.push({ name: "Home" }),
//     },
//     {
//       label: "Monitoring",
//       icon: "pi pi-desktop",
//       command: () => router.push({ name: "Monitoring" }),
//     },
//     {
//       label: "Insight Ekonomi",
//       icon: "pi pi-chart-line",
//       items: [
//         { label: "Lembaga Internasional", route: "/insight/intl" },
//         { label: "BCA", route: "/insight/bca" },
//         { label: "DJSEF", route: "/insight/djsef" },
//         { label: "BRI", route: "/insight/bri" },
//         { label: "LPS", route: "/insight/lps" },
//         { label: "INDEF", route: "/insight/indef" },
//         { label: "Danamon", route: "/insight/danamon" },
//         { label: "Mandiri", route: "/insight/mandiri" },
//         { label: "Pefindo", route: "/insight/pefindo" },
//         { label: "Kemenko", route: "/insight/kemenko" },
//         { label: "Kemenkeu", route: "/insight/kemenkeu" },
//         { label: "Bank Indonesia", route: "/insight/bi" },
//         { label: "Samuel Sekuritas Indonesia", route: "/insight/samuel" },
//       ],
//     },
//     {
//       label: "Data & Indikator",
//       icon: "pi pi-database",
//       items: [
//         // jika bukan lapres, tampilkan Data
//         ...(role !== "lapres" ? [{ label: "Data", route: "/data" }] : []),

//         {
//           label: "Lembar Kerja",
//           url: "https://license365bps-my.sharepoint.com/:x:/g/personal/nhagustina_license365bps_onmicrosoft_com/IQDW5BuHdwLfRbBrsFz10KCaARPuGWByW6mXAOLzkxo8rZ8?rtime=VUjpn92L3kg",
//           target: "_blank",
//         },

//         // jika bukan lapres, tampilkan Dashboard
//         ...(role !== "lapres"
//           ? [{ label: "Dashboard", route: "/dashboard" }]
//           : []),
//       ],
//     },
//     {
//       label: "Kompilasi Angka",
//       icon: "pi pi-calculator",
//       items: [
//         { label: "PDB Pengeluaran", route: "/kompilasi/pengeluaran" },
//         { label: "PDB Produksi", route: "/kompilasi/produksi" },
//       ],
//     },
//     {
//       label: "Suplemen",
//       icon: "pi pi-paperclip",
//       command: () => router.push({ name: "Suplemen" }),
//     },
//     {
//       label: "Materi",
//       icon: "pi pi-book",
//       items: [
//         { label: "Vicon", route: "/materi/vicon" },
//         { label: "Rapat SM", route: "/materi/rapat" },
//         { label: "Paparan Pimpinan", route: "/materi/paparan" },
//         { label: "BRS", route: "/materi/brs" },
//         { label: "Lapres", route: "/materi/lapres" },
//       ],
//     },
//   );

//   return menus;
// });

const items = computed(() => {
  const role = auth.user?.role;

  // =========================
  // MASTER MENU
  // =========================
  const menuMap = {
    beranda: {
      label: "Beranda",
      icon: "pi pi-home",
      command: () => router.push({ name: "Home" }),
    },

    insight: {
      label: "Insight Ekonomi",
      icon: "pi pi-chart-line",
      items: [
        { label: "Lembaga Internasional", route: "/insight/intl" },
        {
          label: "Bank",
          items: [
            { label: "BCA", route: "/insight/bca" },
            { label: "BRI", route: "/insight/bri" },
            { label: "Mandiri", route: "/insight/mandiri" },
            { label: "Danamon", route: "/insight/danamon" },
            { label: "Bank Indonesia", route: "/insight/bi" },
          ],
        },
        {
          label: "Lembaga",
          items: [
            { label: "LPS", route: "/insight/lps" },
            { label: "CORE", route: "/insight/core" },
            { label: "INDEF", route: "/insight/indef" },
            { label: "Pefindo", route: "/insight/pefindo" },
            { label: "Samuel Sekuritas Indonesia", route: "/insight/samuel" },
          ],
        },
        {
          label: "Pemerintah",
          items: [
            { label: "BKPM", route: "/insight/bkpm" },
            { label: "DJSEF", route: "/insight/djsef" },
            { label: "Kemenko", route: "/insight/kemenko" },
            { label: "Kemenkeu", route: "/insight/kemenkeu" },
          ],
        },
      ],
    },

    dataNasional: {
      label: "Nasional",
      icon: "pi pi-server",
      items: [
        {
          label: "Monitoring",
          command: () => router.push({ name: "Monitoring" }),
        },
        { label: "Data", route: "/data" },
        {
          label: "Lembar Kerja",
          url: "https://license365bps-my.sharepoint.com/:x:/g/personal/nhagustina_license365bps_onmicrosoft_com/IQDW5BuHdwLfRbBrsFz10KCaARPuGWByW6mXAOLzkxo8rZ8?e=Ab2g0E",
          target: "_blank",
        },
        { label: "Dashboard", route: "/nasional" },
        {
          label: "Kompilasi Angka",
          items: [
            { label: "PDB Pengeluaran", route: "/kompilasi/pengeluaran" },
            { label: "PDB Produksi", route: "/kompilasi/produksi" },
          ],
        },
        {
          label: "Suplemen",
          command: () => router.push({ name: "Suplemen" }),
        },
      ],
    },

    dataRegional: {
      label: "Regional",
      icon: "pi pi-database",
      items: [
        { label: "Data", route: "/data" },
        { label: "Dashboard", route: "/regional" },
      ],
    },

    materi: {
      label: "Materi",
      icon: "pi pi-book",
      items: [
        { label: "Vicon", route: "/materi/vicon" },
        { label: "Rapat SM", route: "/materi/rapat" },
        { label: "Paparan Pimpinan", route: "/materi/paparan" },
        { label: "BRS", route: "/materi/brs" },
        { label: "Lapres", route: "/materi/lapres" },
      ],
    },

    dataNasionalDnpeng: {
      label: "Nasional",
      icon: "pi pi-server",
      items: [
        {
          label: "Monitoring",
          command: () => router.push({ name: "Monitoring" }),
        },
        {
          label: "Suplemen",
          command: () => router.push({ name: "Suplemen" }),
        },
      ],
    },

    dataNasioanalLapres: {
      label: "Nasional",
      icon: "pi pi-server",
      items: [
        {
          label: "Lembar Kerja",
          url: "https://license365bps-my.sharepoint.com/:x:/g/personal/nhagustina_license365bps_onmicrosoft_com/IQDW5BuHdwLfRbBrsFz10KCaARPuGWByW6mXAOLzkxo8rZ8?e=Ab2g0E",
          target: "_blank",
        },
        {
          label: "Kompilasi Angka",
          items: [
            { label: "PDB Pengeluaran", route: "/kompilasi/pengeluaran" },
            { label: "PDB Produksi", route: "/kompilasi/produksi" },
          ],
        },
        {
          label: "Suplemen",
          command: () => router.push({ name: "Suplemen" }),
        },
      ],
    },

    materiLapres: {
      label: "Materi",
      icon: "pi pi-book",
      items: [{ label: "Lapres", route: "/materi/lapres" }],
    },
  };

  // =========================
  // ROLE CONFIG
  // =========================
  const roleMenus = {
    dnpeng: ["beranda", "insight", "dataNasionalDnpeng", "materi"],

    lapres: ["insight", "dataNasioanalLapres", "materiLapres"],

    dnp: ["materiLapres"],
    default: ["beranda", "insight", "dataNasional", "dataRegional", "materi"],
  };

  const selectedMenus = roleMenus[role] || roleMenus.default;

  return selectedMenus.map((key) => menuMap[key]);
});

// =======================================================
// ====================== MEGA MENU ======================
// =======================================================
// const items = ref([
//   {
//     label: "Beranda",
//     icon: "pi pi-home",
//     command: () => router.push({ name: "Home" }),
//   },
//   {
//     label: "Insight Ekonomi",
//     icon: "pi pi-chart-line",
//     items: [
//       [
//         {
//           label: "Bank",
//           items: [
//             { label: "Lembaga Internasional", route: "/insight/intl" },
//             { label: "BCA", route: "/insight/bca" },
//             { label: "DJSEF", route: "/insight/djsef" },
//             { label: "BRI", route: "/insight/bri" },
//             { label: "LPS", route: "/insight/lps" },
//             // { label: "INDEF", route: "/insight/indef" },
//             // { label: "Danamon", route: "/insight/danamon" },
//             // { label: "Mandiri", route: "/insight/mandiri" },
//             // { label: "Pefindo", route: "/insight/pefindo" },
//             // { label: "Kemenko", route: "/insight/kemenko" },
//             // { label: "Kemenkeu", route: "/insight/kemenkeu" },
//             // { label: "Bank Indonesia", route: "/insight/bi" },
//             // { label: "Samuel Sekuritas Indonesia", route: "/insight/samuel" },
//           ],
//         },
//       ],
//       [
//         {
//           label: "Ekonom",
//           items: [
//             // { label: "Lembaga Internasional", route: "/insight/intl" },
//             // { label: "BCA", route: "/insight/bca" },
//             // { label: "DJSEF", route: "/insight/djsef" },
//             // { label: "BRI", route: "/insight/bri" },
//             // { label: "LPS", route: "/insight/lps" },
//             { label: "INDEF", route: "/insight/indef" },
//             { label: "Danamon", route: "/insight/danamon" },
//             { label: "Mandiri", route: "/insight/mandiri" },
//             { label: "Pefindo", route: "/insight/pefindo" },
//             { label: "Kemenko", route: "/insight/kemenko" },
//             // { label: "Kemenkeu", route: "/insight/kemenkeu" },
//             // { label: "Bank Indonesia", route: "/insight/bi" },
//             // { label: "Samuel Sekuritas Indonesia", route: "/insight/samuel" },
//           ],
//         },
//       ],
//       [
//         {
//           label: "Lembaga Independen",
//           items: [
//             // { label: "Lembaga Internasional", route: "/insight/intl" },
//             // { label: "BCA", route: "/insight/bca" },
//             // { label: "DJSEF", route: "/insight/djsef" },
//             // { label: "BRI", route: "/insight/bri" },
//             // { label: "LPS", route: "/insight/lps" },
//             // { label: "INDEF", route: "/insight/indef" },
//             // { label: "Danamon", route: "/insight/danamon" },
//             // { label: "Mandiri", route: "/insight/mandiri" },
//             // { label: "Pefindo", route: "/insight/pefindo" },
//             // { label: "Kemenko", route: "/insight/kemenko" },
//             { label: "Kemenkeu", route: "/insight/kemenkeu" },
//             { label: "Bank Indonesia", route: "/insight/bi" },
//             { label: "Samuel Sekuritas Indonesia", route: "/insight/samuel" },
//           ],
//         },
//       ],
//     ],
//   },
//   {
//     label: "Data & Indikator",
//     icon: "pi pi-database",
//     items: [
//       [
//         {
//           label: "",
//           items: [
//             { label: "Data", route: "/data" },
//             {
//               label: "Lembar Kerja",
//               url: "https://license365bps-my.sharepoint.com/:x:/g/personal/nhagustina_license365bps_onmicrosoft_com/IQDW5BuHdwLfRbBrsFz10KCaARPuGWByW6mXAOLzkxo8rZ8?rtime=VUjpn92L3kg",
//               target: "_blank",
//             },
//             { label: "Dashboard", route: "/dashboard" },
//           ],
//         },
//       ],
//     ],
//   },
//   {
//     label: "Kompilasi Angka",
//     icon: "pi pi-calculator",
//     items: [
//       [
//         {
//           label: "",
//           items: [
//             { label: "PDB Pengeluaran", route: "/kompilasi/pengeluaran" },
//             { label: "PDB Produksi", route: "/kompilasi/produksi" },
//           ],
//         },
//       ],
//     ],
//   },
//   {
//     label: "Suplemen",
//     icon: "pi pi-paperclip",
//     command: () => router.push({ name: "Suplemen" }),
//   },
//   {
//     label: "Materi",
//     icon: "pi pi-book",
//     items: [
//       [
//         {
//           label: "",
//           items: [
//             { label: "Vicon", route: "/materi/vicon" },
//             { label: "Rapat SM", route: "/materi/rapat" },
//             { label: "Paparan Pimpinan", route: "/materi/paparan" },
//             { label: "BRS", route: "/materi/brs" },
//             { label: "Lapres", route: "/materi/lapres" },
//           ],
//         },
//       ],
//     ],
//   },
// ]);

// const login = () => router.push({ name: "Login" });
const logout = async () => {
  if (auth.isSigningOut) return;

  try {
    await auth.signOut();
    await router.push({ name: "Login" });
  } catch {
    toast.add({
      group: "signout",
      severity: "error",
      summary: "Logout gagal",
      detail: "Pencabutan sesi belum dikonfirmasi. Silakan coba lagi.",
      life: 5000,
    });
  }
};

const endMenu = ref();

const endItems = computed(() => {
  const items = [];

  if (auth.user?.role === "admin") {
    const adminMenus = [
      { label: "Register User", icon: "pi pi-user-plus", route: "Register" },
      {
        label: "Manage User",
        icon: "pi pi-users",
        route: "ManageUser",
      },
      { label: "Upload File", icon: "pi pi-file", route: "UploadFile" },
      {
        label: "Manage File",
        icon: "pi pi-folder-open",
        route: "ManageFile",
      },
      {
        label: "Upload Monitoring",
        icon: "pi pi-chart-pie",
        route: "UploadMonitoring",
      },
    ];

    items.push(
      ...adminMenus.map((m) => ({
        label: m.label,
        icon: m.icon,
        command: () => router.push({ name: m.route }),
      })),
    );
  }

  items.push(
    {
      label: "Change Password",
      icon: "pi pi-key",
      command: () => router.push({ name: "ChangePassword" }),
    },
    {
      label: "Upload Project",
      icon: "pi pi-briefcase",
      command: () => router.push({ name: "UploadProject" }),
    },
    {
      label: "Upload Project Document",
      icon: "pi pi-file-pdf",
      command: () => router.push({ name: "UploadProjectDocument" }),
    },
    {
      label: "Manage Project",
      icon: "pi pi-warehouse",
      command: () => router.push({ name: "ManageProject" }),
    },
  );

  items.push({
    label: "Signout",
    icon: "pi pi-sign-out",
    disabled: auth.isSigningOut,
    command: () => logout(),
  });

  return items;
});

const toggle = (event) => {
  endMenu.value.toggle(event);
};

// kode untuk menyembunyikan endmenu saat scroll
const closeMenu = () => {
  endMenu.value?.hide();
};

onMounted(() => {
  window.addEventListener("scroll", closeMenu);
});

onBeforeUnmount(() => {
  window.removeEventListener("scroll", closeMenu);
});
</script>

<template>
  <Toast group="signout" />
  <div class="sticky top-0 z-150">
    <Menubar
      :model="items"
      class="h-(--navbar-height)"
      :pt="{
        rootList: {
          class: '!gap-0 text-sm',
        },
      }"
    >
      <template #start>
        <Image
          src="/logo-title.png"
          alt="Logo"
          width="90"
          class="mx-2 dark:hidden"
        />
        <Image
          src="/logo-title-dark.png"
          alt="Logo"
          width="90"
          class="mx-2 hidden dark:block"
        />
      </template>
      <template #item="{ item, props, hasSubmenu, root }">
        <router-link
          v-if="item.route"
          v-slot="{ href, navigate }"
          :to="item.route"
          custom
        >
          <a v-ripple :href="href" v-bind="props.action" @click="navigate">
            <span :class="item.icon" />
            <span>{{ item.label }}</span>
          </a>
        </router-link>
        <a
          v-else
          v-ripple
          :href="item.url"
          :target="item.target"
          v-bind="props.action"
        >
          <span :class="item.icon" />
          <span>{{ item.label }}</span>
          <span
            v-if="hasSubmenu"
            :class="[
              root ? 'pi pi-fw pi-angle-down' : 'pi pi-fw pi-angle-right',
              'ml-auto',
            ]"
          />
        </a>
      </template>
      <template #end>
        <!-- <div v-if="!auth.user">
          <Button
            label="Login"
            text
            severity="contrast"
            icon="pi pi-sign-in"
            size="small"
            @click="login"
          />
        </div> -->
        <div>
          <Button
            type="button"
            text
            severity="contrast"
            size="small"
            @click="toggle"
            aria-haspopup="true"
            aria-controls="overlay_menu"
            ><div class="flex items-center gap-2">
              <Image
                src="/logo.png"
                alt="Image"
                width="30"
                class="dark:hidden"
              />
              <Image
                src="/logo-dark.png"
                alt="Image"
                width="30"
                class="hidden dark:block"
              />
              <div class="flex flex-col items-start leading-tight mr-2">
                <span class="font-medium">{{ auth.user?.name }}</span>
                <span class="font-small text-xs italic">{{
                  auth.user?.role
                }}</span>
              </div>
              <i class="pi pi-angle-down" style="font-size: 1rem"></i></div
          ></Button>
          <Menu
            ref="endMenu"
            id="overlay_menu"
            :model="endItems"
            :popup="true"
            :pt="{
              itemIcon: {
                class: '!text-xs',
              },
              itemLabel: {
                class: 'text-sm',
              },
            }"
          />
        </div>
      </template>
    </Menubar>
  </div>

  <!-- <div class="sticky top-0 z-50">
    <MegaMenu
      :model="items"
      class="h-(--navbar-height)"
      :pt="{
        rootList: {
          class: '!gap-0 text-sm',
        },
      }"
    >
      <template #start>
        <Image src="/logo-title.png" alt="Logo" width="90" class="mx-2" />
      </template>
      <template #item="{ item, props, hasSubmenu }">
        <router-link
          v-if="item.route"
          v-slot="{ href, navigate }"
          :to="item.route"
          custom
        >
          <a v-ripple :href="href" v-bind="props.action" @click="navigate">
            <span :class="item.icon" />
            <span>{{ item.label }}</span>
          </a>
        </router-link>
        <a
          v-else
          v-ripple
          :href="item.url"
          :target="item.target"
          v-bind="props.action"
        >
          <span :class="item.icon" />
          <span>{{ item.label }}</span>
          <span v-if="hasSubmenu" class="pi pi-fw pi-angle-down" />
        </a>
      </template>
      <template #end>
        <div v-if="!auth.user">
          <Button
            label="Login"
            text
            severity="contrast"
            icon="pi pi-sign-in"
            size="small"
            @click="login"
          />
        </div>
        <div v-else>
          <Button
            type="button"
            text
            severity="contrast"
            size="small"
            @click="toggle"
            aria-haspopup="true"
            aria-controls="overlay_menu"
            ><div class="flex items-center gap-2">
              <Image src="/logo.png" alt="Image" width="21" />
              <span class="font-medium">{{ auth.user.role }}</span>
              <i class="pi pi-angle-down" style="font-size: 1rem"></i></div
          ></Button>
          <Menu
            ref="endMenu"
            id="overlay_menu"
            :model="endItems"
            :popup="true"
            :pt="{
              itemIcon: {
                class: '!text-xs',
              },
              itemLabel: {
                class: 'text-sm',
              },
            }"
          />
        </div>
      </template>
    </MegaMenu>
  </div> -->
</template>
