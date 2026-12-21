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
    <div
      class="min-h-screen w-full flex flex-col lg:flex-row bg-white dark:bg-neutral-950"
    >
      <!-- ================= LEFT PANEL - BRAND / ILLUSTRATION ================= -->
      <div
        class="relative w-full lg:w-1/2 min-h-[320px] lg:min-h-screen bg-white dark:bg-neutral-950 overflow-hidden flex items-center justify-center"
      >
        <!-- decorative shapes -->
        <div class="pointer-events-none absolute inset-0 overflow-hidden">
          <!-- top capsule -->
          <div
            class="absolute -top-[3%] right-[26%] w-10 h-35 rounded-full bg-gradient-to-b from-blue-300 to-blue-600 dark:from-amber-200 dark:to-amber-500"
          ></div>
          <!-- top-right white blob -->
          <div
            class="absolute hidden lg:block -top-[7%] right-[9%] w-24 h-24 rounded-full bg-blue-500 dark:bg-white"
          ></div>
          <!-- small ring -->
          <div
            class="absolute top-[11%] right-[20%] w-5 h-5 rounded-full border-2 border-blue-600/70 dark:border-white/70"
          ></div>
          <!-- dotted grid top -->
          <div
            class="absolute top-[14%] right-[7%] grid grid-cols-5 grid-rows-3 gap-2"
          >
            <span
              v-for="i in 15"
              :key="`dot-top-${i}`"
              class="w-1 h-1 rounded-full bg-blue-600/70 dark:bg-white/70"
            ></span>
          </div>
          <!-- big soft radial circle behind logo -->
          <div
            class="absolute left-[-12%] top-[14%] w-[380px] h-[380px] rounded-full bg-gradient-to-br from-blue-200/60 to-blue-50/10 dark:from-neutral-500/40 dark:to-neutral-900/10 blur-[1px]"
          ></div>

          <!-- bottom-left small dot -->
          <div
            class="absolute hidden lg:block bottom-[20%] left-[6%] w-9 h-9 rounded-full bg-gradient-to-br from-blue-300 to-blue-600 dark:from-amber-200 dark:to-amber-400"
          ></div>
          <!-- bottom X icon -->
          <div
            class="absolute hidden lg:block bottom-[17%] left-[24%] text-blue-600 dark:text-white text-4xl leading-none"
          >
            ×
          </div>
          <!-- dotted grid bottom -->
          <div
            class="absolute bottom-[10%] left-[13%] grid grid-cols-5 grid-cols-3 gap-2"
          >
            <span
              v-for="i in 15"
              :key="`dot-bot-${i}`"
              class="w-1 h-1 rounded-full bg-blue-600/70 dark:bg-white/70"
            ></span>
          </div>
          <!-- bottom right ring with orbiting dot + big circle -->
          <div
            class="absolute hidden lg:block -bottom-[23%] left-[43%] w-72 h-72 rounded-full border border-blue-600/60 dark:border-white/60"
          ></div>
          <div
            class="absolute hidden lg:block -bottom-[18%] left-[48%] w-56 h-56 rounded-full bg-gradient-to-br from-blue-300 to-blue-600 dark:from-amber-200 dark:to-amber-400"
          ></div>
          <div
            class="absolute bottom-[15%] left-[76%] w-5 h-5 rounded-full bg-blue-600 dark:bg-amber-300"
          ></div>
        </div>

        <!-- brand content -->
        <!-- Diabaikan dulu sesuai request — silakan atur sendiri asset & posisinya -->
        <div
          class="relative z-10 flex flex-col items-center pt-16 lg:items-start px-10 lg:pb-25 lg:px-0 max-w-md"
        >
          <img
            src="/hero.png"
            alt="DEXA"
            class="dark:hidden w-[80%] md:w-[100%] max-w-[100%] h-auto select-none mb-8"
          />

          <img
            src="/hero-dark.png"
            alt="DEXA"
            class="hidden dark:block w-[80%] lg:w-[100%] max-w-[100%] h-auto select-none lg:mb-8"
          />
        </div>
      </div>

      <!-- ======================= CENTER BUTTON ======================= -->
      <!-- floating arrow button on the seam between panels (desktop only) -->
      <div
        class="hidden lg:flex absolute top-1/2 left-1/2 -translate-y-1/2 -translate-x-1/2 w-25 h-25 rounded-full bg-white items-center justify-center"
      ></div>
      <div
        class="hidden lg:flex absolute top-1/2 left-1/2 -translate-y-1/2 -translate-x-1/2 w-20 h-20 rounded-full bg-gradient-to-br from-blue-400 to-blue-700 dark:from-amber-200 dark:to-amber-500 items-center justify-center z-20"
      >
        <i
          class="pi pi-chevron-right text-white dark:text-neutral-900 !text-4xl"
        ></i>
      </div>

      <!-- ================= RIGHT PANEL - LOGIN FORM ================= -->
      <div
        class="w-full lg:w-1/2 flex items-center justify-center px-6 py-12 sm:px-10 lg:px-24 bg-blue-600 dark:bg-white"
      >
        <Form
          v-slot="$form"
          :initialValues
          :resolver
          @submit="onFormSubmit"
          class="flex flex-col w-full sm:w-87 gap-10"
        >
          <div class="flex flex-col items-center gap-1">
            <h1
              class="!text-4xl sm:!text-5xl font-extrabold text-white dark:text-neutral-900"
            >
              Welcome Back!
            </h1>
          </div>
          <div class="flex flex-col gap-4">
            <div class="flex flex-col gap-1">
              <label
                class="font-semibold text-white dark:text-neutral-900"
                for="username"
                >Username</label
              >
              <InputText
                id="username"
                name="username"
                type="text"
                autocomplete="username"
                placeholder="Username"
                fluid
                class="!rounded-full !bg-transparent !border-white/70 !text-white placeholder:!text-white/70 dark:!bg-white dark:!border-neutral-500 dark:!text-neutral-900 dark:placeholder:!text-neutral-400"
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
              <label
                class="font-semibold text-white dark:text-neutral-900"
                for="password"
                >Password</label
              >
              <Password
                :feedback="false"
                inputId="password"
                name="password"
                :inputProps="{ autocomplete: 'current-password' }"
                placeholder="Password"
                toggleMask
                fluid
                :pt="{
                  pcInputText: {
                    root: {
                      class:
                        '!rounded-full !bg-transparent !border-white/70 !text-white placeholder:!text-white/70 dark:!bg-white dark:!border-neutral-500 dark:!text-neutral-900 dark:placeholder:!text-neutral-400',
                    },
                  },
                }"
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
          <div class="flex flex-col items-center pt-10 gap-1">
            <Button
              type="submit"
              severity="contrast"
              variant="outlined"
              label="Login"
              :loading="loading"
              class="w-full !text-white !py-3 !rounded-full !border-0 !font-semibold !bg-gradient-to-r !from-blue-900 !via-blue-600 !to-sky-300 dark:!from-neutral-900 dark:!via-neutral-700 dark:!to-amber-400"
            />
            <!-- <p class="text-xs">
          Don't have an account?
          <router-link :to="{ name: 'Register' }">Register</router-link>
          here
        </p> -->
          </div>
        </Form>
      </div>
    </div>
    <Toast />
  </div>
</template>
