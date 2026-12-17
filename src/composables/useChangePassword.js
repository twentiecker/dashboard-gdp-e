import { ref } from "vue";
import { changePassword } from "@/services/userService";

export function useChangePassword() {
  const loading = ref(false);

  const submitChangePassword = async (payload) => {
    loading.value = true;

    try {
      const result = await changePassword(payload);

      return {
        success: true,
        data: result,
      };
    } catch (error) {
      const { status, data } = error.response ?? {};
      return {
        success: false,
        issues: data?.errors ?? data?.detail?.errors ?? [],
        message: !status
          ? "Server tidak dapat dihubungi. Periksa koneksi lalu coba lagi."
          : status >= 500 || typeof data?.detail !== "string"
            ? "Gagal mengganti password. Periksa isian lalu coba lagi."
            : data.detail,
      };
    } finally {
      loading.value = false;
    }
  };

  return {
    loading,
    submitChangePassword,
  };
}
