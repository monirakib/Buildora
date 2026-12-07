/**
 * Loads the demo data (see demo-data.ts) into the database named in
 * apps/api/.env, or takes it out again. Check that database name before you
 * say yes: these accounts and their listings are visible to anyone using it.
 *
 *   pnpm --filter ./apps/api seed:demo                    only shows the database
 *   pnpm --filter ./apps/api seed:demo --yes              adds the demo data
 *   pnpm --filter ./apps/api seed:demo --remove --yes     removes it
 *
 * Adding needs a password for the demo accounts in DEMO_PASSWORD, so that none
 * is written in this repository. In PowerShell: $env:DEMO_PASSWORD = "..."
 *
 * Run seed:permits, seed:build and seed:prices first on a new database.
 */
import mongoose from "mongoose";
import { connectDb } from "../db/mongoose";
import { EcpsStep } from "../models/EcpsStep";
import { RateComposition } from "../models/RateComposition";
import { DEMO_USERNAMES, removeDemoData, seedDemoData } from "./demo-data";

const remove = process.argv.includes("--remove");
const confirmed = process.argv.includes("--yes");
const password = process.env.DEMO_PASSWORD ?? "";

async function main() {
  await connectDb({ autoIndex: false });
  console.log(`Database "${mongoose.connection.name}" on ${mongoose.connection.host}`);

  if (!confirmed) {
    console.log(`Nothing changed. Add --yes to ${remove ? "remove" : "add"} the demo data.`);
  } else if (remove) {
    const gone = await removeDemoData();
    console.log(`Removed ${gone.users} demo accounts and ${gone.projects} projects.`);
  } else {
    if (password.length < 12) throw new Error("Set DEMO_PASSWORD (12 characters or more).");
    if (!(await EcpsStep.exists({})) || !(await RateComposition.exists({}))) {
      console.log("Warning: run seed:permits, seed:build and seed:prices too.");
    }
    await seedDemoData(password, " (demo)");
    console.log(`Added. Sign in as ${DEMO_USERNAMES[0]} to see a project at every stage.`);
    console.log(`Other accounts: ${DEMO_USERNAMES.slice(1).join(", ")}`);
  }
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
