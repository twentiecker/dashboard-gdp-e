import api from "@/services/api";

export const login = async (username, password) => {
  const formData = new URLSearchParams();
  formData.append("username", username);
  formData.append("password", password);

  const response = await api.post("/api/v1/auth/login", formData, {
    skipAuthRefresh: true,
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
  });

  return response.data;
};

export const refreshToken = async (refresh_token) => {
  const response = await api.post("/api/v1/auth/refresh", {
    refresh_token,
  });

  return response.data;
};

export const revokeSession = (access_token, refresh_token) =>
  api.post("/api/v1/auth/logout", { access_token, refresh_token }, {
    timeout: 10000,
  });

export const register = async (payload) => {
  const response = await api.post("/api/v1/auth/register", {
    name: payload.name,
    email: payload.email,
    password: payload.password,
    role: payload.role,
  });

  return response.data;
};

export const getUsers = (role) => {
  return api.get(`/api/v1/users/${role}`);
};

export const seedUsers = () => api.post("/api/v1/auth/seed-users");

export const deleteUser = (email) => {
  return api.delete(`/api/v1/auth/delete/${email}`);
};
