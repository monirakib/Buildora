import { createServer } from "node:http";
import { createApp } from "./app";
import { env } from "./config/env";
import { connectDb } from "./db/mongoose";
import { attachSignaling } from "./realtime/signaling";
import { startPriceCron } from "./services/priceCron";
import { startReminderCron } from "./services/reminders";

// A promise that fails with nobody waiting on it would otherwise end the whole
// process (Node's default since version 15), taking every signed-in user's
// connection down with it. Log it with its stack and keep serving; the request
// or event that caused it is already lost, but the other users should not be.
process.on("unhandledRejection", (reason) => {
  console.error("[api] Unhandled promise rejection:", reason);
});

async function main() {
  await connectDb();
  const app = createApp();

  // The weekly material-price refresh. Convenience only on Render's free tier,
  // where the instance sleeps and timers die with it — see services/priceCron
  // for the two triggers that actually guarantee freshness.
  startPriceCron();
  // Daily land tax and warranty reminders, same caveat (services/reminders).
  startReminderCron();

  // Wrap Express in a raw HTTP server so Socket.IO (voice-call signaling) can
  // share the same port and CORS as the REST API.
  const server = createServer(app);
  attachSignaling(server);

  server.listen(env.PORT, () => {
    console.log(`[api] Buildora API listening on http://localhost:${env.PORT}`);
  });
}

main().catch((err) => {
  console.error("[api] Failed to start:", err);
  process.exit(1);
});
