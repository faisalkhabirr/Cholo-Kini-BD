import { z } from "zod";

export const EMAIL_STATUSES = [
  "pending",
  "sent",
  "failed",
  "bounced",
  "suppressed",
] as const;

export const emailListQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  status: z.enum(EMAIL_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

export type EmailListQuery = z.infer<typeof emailListQuerySchema>;
