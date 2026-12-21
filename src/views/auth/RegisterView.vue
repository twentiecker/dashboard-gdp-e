<script setup>
import { ref } from "vue";
import { zodResolver } from "@primevue/forms/resolvers/zod";
import { useToast } from "primevue/usetoast";
import { z } from "zod";
import { useRouter } from "vue-router";
import { register } from "@/services/authService";
import { newPasswordSchema } from "@/utils/passwordValidation";

const toast = useToast();
const router = useRouter();
const passwordError = ref("");

const initialValues = ref({
  name: "",
  username: "",
  password: "",
  role: null,
});

const roles = ref([
  { name: "Direktur", code: "direktur" },
  { name: "Konsolidator", code: "konsolidator" },
  { name: "PKRT", code: "pkrt" },
  { name: "PKLNPRT", code: "pklnprt" },
  { name: "PMTB", code: "pmtb" },
  { name: "PI", code: "pi" },
  { name: "XM", code: "xm" },
  { name: "DNPeng", code: "dnpeng" },
  { name: "DNP (Direktorat Neraca Produksi)", code: "dnp" },
  { name: "Lapres", code: "lapres" },
]);

const resolver = ref(
  zodResolver(
    z.object({
      name: z.string().min(1, { message: "Name is required." }),
      username: z
        .string()
        .min(1, { message: "Email is required." })
        .email({ message: "Invalid email address." }),
      password: newPasswordSchema,
      role: z.union([
        z.object({
          code: z.string().min(1, "Role is required."),
        }),
        z.any().refine((val) => false, { message: "Role is required." }),
      ]),
    }),
  ),
);

const onFormSubmit = async ({ valid, values }) => {
  passwordError.value = "";
  if (!valid) return;

  try {
    const payload = {
      name: values.name,
      email: values.username, // mapping ke backend
      password: values.password,
      role: values.role.code, // ambil code
    };

    await register(payload);
  } catch (err) {
    const { status, data } = err.response ?? {};
    if (status === 422 && Array.isArray(data?.errors)) {
      const issue = data.errors.find(({ field }) => field === "password");
      if (issue?.message) {
        passwordError.value = issue.message;
        return;
      }
    }

    toast.add({
      severity: "error",
      summary: "Registration failed",
      detail: typeof data?.detail === "string"
        ? data.detail
        : "Terjadi kesalahan saat register",
      life: 3000,
    });
    return;
  }

  await router.push({ name: "ManageUser" });
  toast.add({
    group: "registration",
    severity: "success",
    summary: "Registration success!",
    detail: "User berhasil dibuat",
    life: 3000,
  });
};
</script>

<template>
  <div class="app-container">
    <div class="flex justify-center">
      <Toast />

      <Form
        v-slot="$form"
        :initialValues
        :resolver
        @submit="onFormSubmit"
        class="flex flex-col gap-10 w-full sm:w-80"
      >
        <div class="flex flex-col items-center gap-1">
          <h1>Register User</h1>
          <p class="text-center">
            Please input name, email, password and role.
          </p>
        </div>
        <div class="flex flex-col gap-2">
          <div class="flex flex-col gap-1">
            <InputText name="name" type="text" placeholder="Name" fluid />
            <Message
              v-if="$form.name?.invalid"
              severity="error"
              size="small"
              variant="simple"
              >{{ $form.name.error?.message }}</Message
            >
          </div>
          <div class="flex flex-col gap-1">
            <InputText name="username" type="text" placeholder="Email" fluid />
            <Message
              v-if="$form.username?.invalid"
              severity="error"
              size="small"
              variant="simple"
              >{{ $form.username.error?.message }}</Message
            >
          </div>
          <div class="flex flex-col gap-1">
            <Password
              name="password"
              placeholder="Password"
              :feedback="false"
              toggleMask
              fluid
              @update:model-value="passwordError = ''"
            />
            <Message v-if="passwordError" severity="error" size="small" variant="simple" role="alert">
              {{ passwordError }}
            </Message>
            <template v-if="$form.password?.invalid">
              <Message
                v-for="(error, index) of $form.password.errors"
                :key="index"
                severity="error"
                size="small"
                variant="simple"
                >{{ error.message }}</Message
              >
            </template>
          </div>
          <div class="flex flex-col gap-1">
            <Select
              name="role"
              :options="roles"
              optionLabel="name"
              placeholder="Select a Role"
              fluid
            />
            <Message
              v-if="$form.role?.invalid"
              severity="error"
              size="small"
              variant="simple"
              >{{ $form.role.error?.message }}</Message
            >
          </div>
        </div>
        <div class="flex flex-col items-center gap-1">
          <Button
            type="submit"
            variant="outlined"
            severity="contrast"
            label="Register"
            class="w-full"
          />
          <!-- <p class="text-xs">
          Already have an account?
          <router-link :to="{ name: 'Login' }">Login</router-link>
          here
        </p> -->
        </div>
      </Form>
    </div>
  </div>
</template>
