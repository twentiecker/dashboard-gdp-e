import api from "@/services/api";

export const getMyProfile = async () => {
  const response = await api.get("/api/v1/users/me", { skipAuthRefresh: true });
  return response.data;
};

export const changePassword = async (payload) => {
  const response = await api.put("/api/v1/users/change-password", payload);

  return response.data;
};
