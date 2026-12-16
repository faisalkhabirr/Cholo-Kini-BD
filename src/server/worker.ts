import "dotenv/config";
import { PgBoss } from "pg-boss";
import { env } from "@/lib/env";
import { runEmailOutboxJob } from "./jobs/email";
import { runOrderExpiryJob, runShipDeadlineAlertJob } from "./jobs/expiry";
import { runInventoryReconciliationJob } from "./jobs/reconcile";
import {
  IMAGE_PROCESSING_QUEUE,
  IMAGE_QUEUE_OPTIONS,
  runImageProcessingJob,
  type ImageProcessingJob,
} from "./jobs/images";

const QUEUES = {
  expire: "orders.expire-due",
  alerts: "orders.ship-deadline-alerts",
  reconcile: "inventory.reconcile",
  email: "emails.send",
  images: IMAGE_PROCESSING_QUEUE,
} as const;

async function main() {
  const boss = new PgBoss({
    connectionString: env.DATABASE_URL,
    schema: "pgboss",
  });

  boss.on("error", (error) => {
    console.error("pg-boss error", error instanceof Error ? error.message : error);
  });

  await boss.start();

  for (const queue of Object.values(QUEUES)) {
    await boss.createQueue(
      queue,
      queue === IMAGE_PROCESSING_QUEUE ? IMAGE_QUEUE_OPTIONS : undefined,
    );
  }

  await boss.schedule(QUEUES.expire, "*/5 * * * *", null, {
    tz: "UTC",
    missed: "once",
  });
  await boss.schedule(QUEUES.alerts, "*/15 * * * *", null, {
    tz: "UTC",
    missed: "once",
  });
  await boss.schedule(QUEUES.reconcile, "0 20 * * *", null, {
    tz: "UTC",
    missed: "once",
  });
  await boss.schedule(QUEUES.email, "* * * * *", null, {
    tz: "UTC",
    missed: "once",
  });

  await boss.work(QUEUES.expire, async (jobs) => {
    await runOrderExpiryJob();
    return jobs.length;
  });
  await boss.work(QUEUES.alerts, async (jobs) => {
    await runShipDeadlineAlertJob();
    return jobs.length;
  });
  await boss.work(QUEUES.reconcile, async (jobs) => {
    await runInventoryReconciliationJob();
    return jobs.length;
  });
  await boss.work(QUEUES.email, async (jobs) => {
    await runEmailOutboxJob();
    return jobs.length;
  });
  await boss.work<ImageProcessingJob, number>(
    IMAGE_PROCESSING_QUEUE,
    { batchSize: 1, localConcurrency: 1 },
    async (jobs) => {
      for (const job of jobs) {
        await runImageProcessingJob(job.data);
      }
      return jobs.length;
    },
  );

  console.log(
    "Worker started: order expiry every 5 min, dispatch alerts every 15 min, email outbox every minute, inventory reconciliation daily at 02:00 Asia/Dhaka, image variants in background.",
  );

  let stopping = false;
  const shutdown = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    console.log(`Received ${signal}; stopping worker.`);
    await boss.stop({ graceful: true });
    process.exit(0);
  };

  process.on("SIGINT", () => {
    void shutdown("SIGINT");
  });
  process.on("SIGTERM", () => {
    void shutdown("SIGTERM");
  });
}

main().catch((error) => {
  console.error(
    "Worker failed to start",
    error instanceof Error ? error.message : error,
  );
  process.exit(1);
});
