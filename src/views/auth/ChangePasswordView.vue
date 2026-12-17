<script setup>
import { reactive, ref } from "vue";
import { zodResolver } from "@primevue/forms/resolvers/zod";
import { useToast } from "primevue/usetoast";
import { z } from "zod";
import { useRouter } from "vue-router";
import { useChangePassword } from "@/composables/useChangePassword";
import { useAuthStore } from "@/stores/auth";

const { loading, submitChangePassword } = useChangePassword();
const auth = useAuthStore();
const router = useRouter();
const toast = useToast();

const fields = [
  { name: "oldPassword", apiName: "old_password", label: "Password lama", autocomplete: "current-password" },
  { name: "newPassword", apiName: "new_password", label: "Password baru", autocomplete: "new-password" },
  { name: "confirmPassword", apiName: "confirm_password", label: "Konfirmasi password baru", autocomplete: "new-password" },
];

const initialValues = { oldPassword: "", newPassword: "", confirmPassword: "" };
const serverErrors = reactive({});
const formError = ref("");
const completed = ref(false);

const resolver = zodResolver(
  z.object({
    oldPassword: z.string().min(1, "Password lama wajib diisi."),
    newPassword: z.string().superRefine((value, ctx) => {
      if (/^[\p{White_Space}\u001c-\u001f]*$/u.test(value)) {
        ctx.addIssue({ code: "custom", message: "Password baru wajib diisi dan tidak boleh hanya berisi whitespace." });
      } else if ([...value].length < 5) {
        ctx.addIssue({ code: "custom", message: "Password baru minimal 5 karakter." });
      }
    }),
    confirmPassword: z.string().min(1, "Konfirmasi password wajib diisi."),
  }).superRefine(({ oldPassword, newPassword, confirmPassword }, ctx) => {
    if (newPassword && oldPassword === newPassword) {
      ctx.addIssue({ code: "custom", path: ["newPassword"], message: "Password baru tidak boleh sama dengan password lama." });
    }
    if (confirmPassword && newPassword !== confirmPassword) {
      ctx.addIssue({ code: "custom", path: ["confirmPassword"], message: "Konfirmasi password tidak cocok." });
    }
  }),
);

async function onFormSubmit({ valid, values }) {
  if (loading.value || completed.value) return;
  formError.value = "";
  for (const { name } of fields) delete serverErrors[name];
  if (!valid) return;

  const payload = Object.fromEntries(fields.map(({ name, apiName }) => [apiName, values[name]]));
  const result = await submitChangePassword(payload);
  if (!result.success) {
    for (const issue of result.issues) {
      const field = fields.find(({ apiName }) => apiName === issue.field);
      if (field) serverErrors[field.name] = issue.message;
    }
    if (Object.keys(serverErrors).length === 0) formError.value = result.message;
    return;
  }

  completed.value = true;
  auth.logout();
  toast.add({
    group: "session",
    severity: "success",
    summary: "Password berhasil diganti",
    detail: "Silakan masuk kembali dengan password baru.",
    life: 5000,
  });
  await router.replace({ name: "Login" });
}
</script>

<template>
  <div class="app-container">
    <div class="flex justify-center">
      <Form
        v-slot="$form"
        :initialValues
        :resolver
        @submit="onFormSubmit"
        class="flex flex-col gap-6 w-full sm:w-80"
      >
        <h1 class="text-center">Change Password</h1>
        <Message v-if="formError" severity="error" role="alert">{{ formError }}</Message>

        <div v-for="field in fields" :key="field.name" class="flex flex-col gap-1">
          <label :for="field.name">{{ field.label }}</label>
          <Password
            :name="field.name"
            :inputId="field.name"
            :inputProps="{ autocomplete: field.autocomplete }"
            :feedback="false"
            :invalid="Boolean(serverErrors[field.name] || $form[field.name]?.invalid)"
            :disabled="loading || completed"
            toggleMask
            fluid
            @update:model-value="delete serverErrors[field.name]"
          />
          <small v-if="field.name === 'newPassword'" class="text-surface-500">
            Minimal 5 karakter.
          </small>
          <Message
            v-if="serverErrors[field.name]"
            severity="error"
            size="small"
            variant="simple"
            role="alert"
          >{{ serverErrors[field.name] }}</Message>
          <template v-else-if="$form[field.name]?.invalid">
            <Message
              v-for="(error, index) in $form[field.name].errors"
              :key="index"
              severity="error"
              size="small"
              variant="simple"
              role="alert"
            >{{ error.message }}</Message>
          </template>
        </div>

        <Button
          type="submit"
          variant="outlined"
          severity="contrast"
          label="Ganti password"
          :loading="loading"
          :disabled="completed"
          class="w-full"
        />
      </Form>
    </div>
  </div>
</template>
