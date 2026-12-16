import { defineStore } from "pinia";
import { login as loginAPI, refreshToken, revokeSession } from "@/services/authService";
import { jwtDecode } from "jwt-decode";
import { getMyProfile } from "@/services/userService";

let pendingRefresh;

function readStoredUser() {
  try {
    return JSON.parse(localStorage.getItem("user"));
  } catch {
    return null;
  }
}

export function isSessionRejected(error) {
  const status = error.response?.status;
  return status === 401 || status === 403 || status === 404;
}

export const useAuthStore = defineStore("auth", {
  state: () => ({
    accessToken: localStorage.getItem("access_token") || null,
    refreshToken: localStorage.getItem("refresh_token") || null,
    user: readStoredUser(),
    isSigningOut: false,
  }),

  actions: {
    async restoreSession() {
      if (this.accessToken && this.user) return true;

      if (this.accessToken && !this.isTokenExpired(this.accessToken)) {
        try {
          const user = await getMyProfile();
          this.user = user;
          localStorage.setItem("user", JSON.stringify(user));
          return true;
        } catch (error) {
          if (error.response?.status === 403) {
            this.logout();
            return false;
          }
          if (error.response?.status !== 401) throw error;
        }
      }

      if (this.refreshToken) {
        try {
          await this.refresh();
          return true;
        } catch (error) {
          if (!isSessionRejected(error)) throw error;
        }
      }

      this.logout();
      return false;
    },

    async login(username, password) {
      const res = await loginAPI(username, password);

      this.accessToken = res.access_token;
      this.refreshToken = res.refresh_token;
      this.user = res.user;

      localStorage.setItem("access_token", res.access_token);
      localStorage.setItem("refresh_token", res.refresh_token);
      localStorage.setItem("user", JSON.stringify(res.user));
    },

    logout() {
      this.accessToken = null;
      this.refreshToken = null;
      this.user = null; // 🔥 reset user

      localStorage.removeItem("access_token");
      localStorage.removeItem("refresh_token");
      localStorage.removeItem("user");
    },

    async signOut() {
      if (this.isSigningOut) return;
      this.isSigningOut = true;

      try {
        await pendingRefresh?.catch(() => {});
        if (this.accessToken && this.refreshToken) {
          await revokeSession(this.accessToken, this.refreshToken);
        }
        this.logout();
      } finally {
        this.isSigningOut = false;
      }
    },

    async refresh() {
      if (pendingRefresh) return pendingRefresh;

      pendingRefresh = refreshToken(this.refreshToken).then((res) => {
        this.accessToken = res.access_token;
        this.refreshToken = res.refresh_token;
        this.user = res.user;

        localStorage.setItem("access_token", res.access_token);
        localStorage.setItem("refresh_token", res.refresh_token);
        localStorage.setItem("user", JSON.stringify(res.user));
      });
      try {
        await pendingRefresh;
      } finally {
        pendingRefresh = undefined;
      }
    },

    isTokenExpired(token) {
      try {
        const decoded = jwtDecode(token);
        return !Number.isFinite(decoded.exp) || decoded.exp * 1000 <= Date.now();
      } catch {
        return true;
      }
    },
  },

  getters: {
    isAuthenticated: (state) => !!state.accessToken,
    isAdmin: (state) => state.user?.role === "admin",
    isUser: (state) => state.user?.role === "user",
  },
});
