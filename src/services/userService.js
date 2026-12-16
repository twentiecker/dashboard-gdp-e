import api from "@/services/api";

export const getMyProfile = async () => {
  const response = await api.get("/api/v1/users/me", { skipAuthRefresh: true });
  return response.data;
};
