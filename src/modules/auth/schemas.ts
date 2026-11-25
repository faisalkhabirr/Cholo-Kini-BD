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
