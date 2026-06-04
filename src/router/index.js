import { createRouter, createWebHistory } from "vue-router";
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

router.beforeEach((to) => {
  const auth = useAuthStore();

  // restore session jika ada token
  if (!auth.user && auth.accessToken) {
    auth.init();
  }

  // =========================
  // AUTH CHECK
  // =========================
  const requiresAuth = to.matched.some((record) => record.meta.requiresAuth);
  if (requiresAuth && !auth.isAuthenticated) {
    return { name: "Login" };
  }

  // if (to.meta.requiresAuth && !auth.isAuthenticated) {
  //   return { name: "Unauthorized" };
  // }

  // =========================
  // JIKA SUDAH LOGIN, TIDAK BISA KE LOGIN PAGE
  // =========================
  if (to.name === "login" && auth.isAuthenticated) {
    return { name: "Home" };
  }

  // =========================
  // KHUSUS ROLE LAPRES KE HOME
  // =========================
  if (to.name === "Home" && auth.user?.role === "lapres") {
    return {
      name: "Kompilasi",
      params: { pdb: "pengeluaran" },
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

    if (role === "lapres" && category !== "lapres") {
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

  // role check
  // if (to.meta.role && auth.user?.role !== to.meta.role) {
  //   return { name: "Unauthorized" };
  // }

  return true;
});

export default router;
