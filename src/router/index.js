import { createRouter, createWebHistory } from "vue-router";
import { useToast } from "primevue/usetoast";
import { useAuthStore } from "@/stores/auth";
import { categoryContent } from "@/constants/categoryContent";
import authRoutes from "@/router/auth.routes";
import appRoutes from "@/router/app.routes";
import errorRoutes from "@/router/error.routes";

const routes = [...authRoutes, ...appRoutes, ...errorRoutes];

const router = createRouter({
  history: createWebHistory(),
  routes,
});

router.beforeEach(async (to) => {
  const auth = useAuthStore();

  // =========================
  // AUTH CHECK
  // =========================
  const requiresAuth = to.matched.some((record) => record.meta.requiresAuth);
  if (requiresAuth && (!auth.accessToken || !auth.user)) {
    const toast = useToast();
    try {
      if (!(await auth.restoreSession())) return { name: "Login" };
    } catch {
      toast.add({
        group: "session",
        severity: "error",
        summary: "Sesi belum bisa dipulihkan",
        detail: "Periksa koneksi lalu coba buka halaman ini lagi.",
        life: 5000,
      });
      return false;
    }
  }

  // =========================
  // JIKA SUDAH LOGIN, TIDAK BISA KE LOGIN PAGE
  // =========================
  if (to.name === "Login" && auth.isAuthenticated && auth.user) {
    return { name: "Home" };
  }

  // =========================
  // KHUSUS ROLE LAPRES DAN DNP, HOME DIARAHKAN KE MATERI LAPRES
  // =========================
  if (
    to.name === "Home" &&
    (auth.user?.role === "lapres" || auth.user?.role === "dnp")
  ) {
    return {
      name: "Materi",
      params: { category: "lapres" },
    };
  }

  // =========================
  // KHUSUS ROLE MAGANG KE HOME
  // =========================
  if (to.name === "Home" && auth.user?.role === "magang") {
    return { name: "Dashboard" };
  }

  // =========================
  // KHUSUS ROLE LAPRES KE MATERI LAPRES
  // =========================
  if (to.meta.restrictCategoryByRole) {
    const role = auth.user?.role;
    const category = to.params.category;

    if ((role === "lapres" || role === "dnp") && category !== "lapres") {
      return { name: "Unauthorized" };
    }
  }

  // =========================
  // ROLE CHECK (MULTI ROLE)
  // =========================
  const allowedRoles = to.meta.roles;
  if (allowedRoles && !allowedRoles.includes(auth.user?.role)) {
    return { name: "Unauthorized" };
  }

  // =========================
  // VALIDASI PARAMS CATEGORY
  // =========================
  if (to.meta.validateCategory) {
    const contentData = categoryContent[to.params.category];

    if (!contentData) {
      return { name: "NotFound" };
    }
  }

  return true;
});

export default router;
