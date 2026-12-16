import { PgBoss } from "pg-boss";
import { env } from "@/lib/env";
import { processQueuedProductImage } from "@/modules/catalog/service";

export const IMAGE_PROCESSING_QUEUE = "images.process";

export const IMAGE_QUEUE_OPTIONS = {
  retryLimit: 3,
  retryDelay: 5,
  expireInSeconds: 300,
} as const;

export type ImageProcessingJob = {
  productId: string;
  imageId: string;
};

type GlobalWithBoss = typeof globalThis & {
  __threeCartImageBoss?: Promise<PgBoss>;
};

async function getWebBoss(): Promise<PgBoss> {
  const globalForQueue = globalThis as GlobalWithBoss;
  if (!globalForQueue.__threeCartImageBoss) {
    globalForQueue.__threeCartImageBoss = (async () => {
      const boss = new PgBoss({
        connectionString: env.DATABASE_URL,
        schema: "pgboss",
        max: 2,
        supervise: false,
        schedule: false,
      });
      boss.on("error", (error) => {
        console.error(
          "Image processing queue error",
          error instanceof Error ? error.message : error,
        );
      });
      await boss.start();
      await boss.createQueue(IMAGE_PROCESSING_QUEUE, IMAGE_QUEUE_OPTIONS);
      return boss;
    })().catch((error) => {
      globalForQueue.__threeCartImageBoss = undefined;
      throw error;
    });
  }
  return globalForQueue.__threeCartImageBoss;
}

export async function enqueueImageProcessing(
  job: ImageProcessingJob,
): Promise<void> {
  const boss = await getWebBoss();
  await boss.send(IMAGE_PROCESSING_QUEUE, job, {
    singletonKey: job.imageId,
  });
}

export async function runImageProcessingJob(
  job: ImageProcessingJob,
): Promise<boolean> {
  return processQueuedProductImage(job);
}
