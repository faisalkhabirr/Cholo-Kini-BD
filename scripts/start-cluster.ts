import "dotenv/config";
import cluster from "node:cluster";
import http from "node:http";
import next from "next";

const port = Number(process.env.PORT ?? 3000);
const workers = Math.max(1, Number(process.env.WEB_CONCURRENCY ?? 1));

async function startWorker() {
  const app = next({ dev: false });
  await app.prepare();
  const handle = app.getRequestHandler();

  http
    .createServer((request, response) => {
      void handle(request, response);
    })
    .listen(port, () => {
      console.log(`Next worker ${process.pid} listening on ${port}`);
    });
}

if (cluster.isPrimary && workers > 1) {
  console.log(`Starting ${workers} Next workers on port ${port}`);
  for (let index = 0; index < workers; index += 1) {
    cluster.fork();
  }
  cluster.on("exit", (worker, code, signal) => {
    if (code === 0) return;
    console.error(
      `Next worker ${worker.process.pid} exited (${signal ?? code}); restarting`,
    );
    cluster.fork();
  });
} else {
  void startWorker();
}
