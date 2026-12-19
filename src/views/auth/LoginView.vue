<script setup>
import { ref } from "vue";
import { useToast } from "primevue/usetoast";
import { useRouter } from "vue-router";
import { useAuthStore } from "@/stores/auth";

const auth = useAuthStore();

const toast = useToast();
const router = useRouter();

const loading = ref(false);

const initialValues = ref({
  username: "",
  password: "",
});

const resolver = ({ values }) => {
  const errors = { username: [], password: [] };

  if (!values.username) {
    errors.username.push({
      type: "required",
      message: "Username is required.",
    });
  }

  if (values.username?.length < 3) {
    errors.username.push({
      type: "minimum",
      message: "Username must be at least 3 characters long.",
    });
  }

  if (!values.password) {
    errors.password.push({
      type: "required",
      message: "Password is required.",
    });
  }

  if (values.password?.length < 5) {
    errors.password.push({
      type: "minimum",
      message: "Password must be at least 6 characters long.",
    });
  }

  return {
    values,
    errors,
  };
};

const onFormSubmit = async ({ valid, values }) => {
  if (!valid) return;

  loading.value = true;

  try {
    await auth.login(values.username, values.password);

    toast.add({
      severity: "success",
      summary: "Login berhasil!",
      life: 3000,
    });

    router.push({ name: "Home" });
  } catch (error) {
    const response = error.response;
    let detail = "Login belum berhasil. Coba lagi.";

    if (response?.status === 401) {
      detail = "Email atau password salah.";
    } else if (response?.status === 403 && response.data?.detail === "User inactive") {
      detail = "Akun tidak aktif.";
    } else if (error.request && !response) {
      detail = "Tidak dapat terhubung ke server. Coba lagi.";
    }

    toast.add({
      severity: "error",
      summary: "Login gagal",
      detail,
      life: 3000,
    });
  } finally {
    loading.value = false;
  }
};
</script>

<template>
  <div class="auth-container">
    <Toast />

    <Form
      v-slot="$form"
      :initialValues
      :resolver
      @submit="onFormSubmit"
      class="flex flex-col gap-10 w-full sm:w-56"
    >
      <div class="flex flex-col items-center gap-1">
        <h1>Welcome Back!</h1>
        <p class="text-center">Enter your password and username.</p>
      </div>
      <div class="flex flex-col gap-4">
        <div class="flex flex-col gap-1">
          <label for="username" class="font-semibold">Username</label>
          <InputText
            id="username"
            name="username"
            type="text"
            autocomplete="username"
            placeholder="Username"
            fluid
          />
          <Message
            v-if="$form.username?.invalid"
            severity="error"
            size="small"
            variant="simple"
            >{{ $form.username.error?.message }}</Message
          >
        </div>
        <div class="flex flex-col gap-1">
          <label for="password" class="font-semibold">Password</label>
          <Password
            :feedback="false"
            inputId="password"
            name="password"
            :inputProps="{ autocomplete: 'current-password' }"
            placeholder="Password"
            toggleMask
            fluid
          />
          <Message
            v-if="$form.password?.invalid"
            severity="error"
            size="small"
            variant="simple"
            >{{ $form.password.error?.message }}</Message
          >
        </div>
      </div>
      <div class="flex flex-col items-center gap-1">
        <Button
          type="submit"
          severity="contrast"
          variant="outlined"
          label="Login"
          :loading="loading"
          class="w-full"
        />
        <!-- <p class="text-xs">
          Don't have an account?
          <router-link :to="{ name: 'Register' }">Register</router-link>
          here
        </p> -->
      </div>
    </Form>
  </div>
</template>
