import { z } from "zod";

export const newPasswordSchema = z.string().superRefine((value, ctx) => {
  if (/^[\p{White_Space}\u001c-\u001f]*$/u.test(value)) {
    ctx.addIssue({
      code: "custom",
      message: "Password baru wajib diisi dan tidak boleh hanya berisi whitespace.",
    });
  } else if ([...value].length < 5) {
    ctx.addIssue({
      code: "custom",
      message: "Password baru minimal 5 karakter.",
    });
  }
});
