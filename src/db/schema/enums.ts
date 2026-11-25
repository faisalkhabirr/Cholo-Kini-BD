import { pgEnum } from "drizzle-orm/pg-core";

export const staffRoleEnum = pgEnum("staff_role", [
  "OWNER",
  "MANAGER",
  "MODERATOR",
  "WORKER",
]);

export const staffStatusEnum = pgEnum("staff_status", [
  "INVITED",
  "ACTIVE",
  "SUSPENDED",
]);

export const productStatusEnum = pgEnum("product_status", [
  "DRAFT",
  "ACTIVE",
  "ARCHIVED",
]);

export const orderStatusEnum = pgEnum("order_status", [
  "pending",
  "contacted",
  "confirmed",
  "ready",
  "shipped",
  "delivered",
  "cancelled",
  "failed",
  "returned",
  "expired",
]);

export const paymentMethodEnum = pgEnum("payment_method", [
  "cod",
  "bkash",
  "sslcommerz",
]);

export const paymentStatusEnum = pgEnum("payment_status", [
  "cod_pending",
  "cod_collected",
  "paid",
  "refunded",
  "failed",
]);

export const stockLedgerTypeEnum = pgEnum("stock_ledger_type", [
  "initial",
  "reserve",
  "confirm_lock",
  "ship_deduct",
  "release",
  "return_restock",
  "restock",
  "adjustment",
  "damage",
]);

export const emailStatusEnum = pgEnum("email_status", [
  "pending",
  "sent",
  "failed",
  "bounced",
  "suppressed",
]);

export const orderSourceEnum = pgEnum("order_source", [
  "facebook",
  "direct",
  "google",
  "other",
]);
