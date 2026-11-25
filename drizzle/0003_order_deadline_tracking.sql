ALTER TABLE "orders" ADD COLUMN "ship_alert_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "ship_by_extended_at" timestamp with time zone;