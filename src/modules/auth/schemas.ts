import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1).max(256),
});

export const twoFactorVerifySchema = z.object({
  code: z.string().trim().min(6).max(20),
});

export const inviteStaffSchema = z.object({
  email: z.string().trim().email(),
  role: z.enum(["OWNER", "MANAGER", "MODERATOR", "WORKER"]),
});

export const acceptInvitationSchema = z.object({
  token: z.string().min(16),
  name: z.string().trim().min(2).max(120),
  password: z.string().min(12).max(256),
});

export const createStaffSchema = z.object({
  name: z.string().trim().min(2, "Enter the staff member's name.").max(120),
  email: z.string().trim().email("Enter a valid email address."),
  role: z.enum(["OWNER", "MANAGER", "MODERATOR", "WORKER"]),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Enter your current password.").max(256),
  newPassword: z
    .string()
    .min(12, "Password must be at least 12 characters.")
    .max(256, "Password is too long."),
});

export const updateStaffSchema = z
  .object({
    role: z.enum(["OWNER", "MANAGER", "MODERATOR", "WORKER"]).optional(),
    status: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
  })
  .refine((value) => value.role !== undefined || value.status !== undefined, {
    message: "Provide a role or status",
  });

export const enableTwoFactorSchema = z.object({
  code: z.string().trim().min(6).max(20),
});
