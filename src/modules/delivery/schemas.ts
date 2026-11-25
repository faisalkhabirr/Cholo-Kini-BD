import { z } from "zod";

export const deliveryExportQuerySchema = z.object({
  status: z.enum(["confirmed", "ready"]).optional(),
});

export const bulkShipSchema = z.object({
  orderIds: z.array(z.string().uuid()).min(1, "Select at least one order.").max(100),
  courierName: z.string().trim().min(2, "Enter the courier name.").max(120),
  trackingCode: z.string().trim().max(120).optional(),
});

export type BulkShipInput = z.infer<typeof bulkShipSchema>;
