import { createServer } from "node:http";
import { createApp } from "./app";
import { env } from "./config/env";
import { connectDb } from "./db/mongoose";
import { attachSignaling } from "./realtime/signaling";
import { log } from "./services/logger";
import { startPriceCron } from "./services/priceCron";

async function main() {
  await connectDb();
  const app = createApp();

  // The weekly material-price refresh. Convenience only on Render's free tier,
  // where the instance sleeps and timers die with it — see services/priceCron
  // for the two triggers that actually guarantee freshness.
  startPriceCron();

  // Wrap Express in a raw HTTP server so Socket.IO (voice-call signaling) can
  // share the same port and CORS as the REST API.
  const server = createServer(app);
  attachSignaling(server);

  server.listen(env.PORT, () => {
    console.log(`[api] Buildora API listening on http://localhost:${env.PORT}`);
  });
}

/**
 * A promise nobody awaited that then rejected — the fire-and-forget `notify()`
 * calls are the likely source. Node's default prints an unstructured trace;
 * this puts it in the same JSON stream as everything else so it can be found.
 * It does not exit: one failed notification is not a reason to drop every
 * open connection on the instance.
 */
process.on("unhandledRejection", (reason) => {
  log.error("unhandled_rejection", { error: reason });
});

main().catch((err) => {
  log.error("startup_failed", { error: err });
  process.exit(1);
});
