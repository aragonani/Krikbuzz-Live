import { z } from "zod";

export const roles = ["fan", "admin"] as const;
export const sessionSeconds = 3600;
export type Role = (typeof roles)[number];

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  password: z
    .string()
    .min(1)
    .max(72)
    .refine(
      (password) => new TextEncoder().encode(password).length <= 72,
      "Password must fit in 72 bytes",
    ),
});

// Zod strips extra fields, including client-supplied roles.
export const signupSchema = loginSchema.extend({
  name: z.string().trim().min(1).max(60),
  password: loginSchema.shape.password.min(8).regex(/\S/),
});

export type Login = z.infer<typeof loginSchema>;
export type Signup = z.infer<typeof signupSchema>;
export type PublicUser = { id: string; email: string; name: string; role: Role };
export type AuthResponse = { token: string; user: PublicUser };
