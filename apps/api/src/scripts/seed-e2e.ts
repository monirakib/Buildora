/**
 * Creates (or removes) a throwaway land-owner account for the Playwright
 * end-to-end tests.
 *
 *   E2E_PASSWORD=<pick-something-strong> pnpm seed:e2e          # create / reset
 *   pnpm seed:e2e -- --remove                                   # delete it again
 *
 * The password comes from the environment on purpose: there is no default, so
 * a known password never ends up in a shared database. The account is tagged
 * with the "e2e-" prefix so it is easy to spot, and re-running just resets it.
 */
import mongoose from "mongoose";
import { UserRole, VerificationStatus } from "@buildora/shared";
import { connectDb } from "../db/mongoose";
import { User } from "../models/User";
import { hashPassword } from "../services/password";

const EMAIL = "e2e-landowner@example.test";
const USERNAME = "e2e_landowner";

async function main() {
  const remove = process.argv.includes("--remove");
  const password = process.env.E2E_PASSWORD;

  if (!remove && (!password || password.length < 8)) {
    console.error("[seed:e2e] Set E2E_PASSWORD (at least 8 characters) first.");
    process.exit(1);
  }

  const connected = await connectDb();
  if (!connected) {
    console.error("[seed:e2e] MONGODB_URI is not set, can't seed without a database.");
    process.exit(1);
  }

  if (remove) {
    const result = await User.deleteOne({ email: EMAIL });
    console.log(`[seed:e2e] Removed ${result.deletedCount} account(s).`);
  } else {
    const passwordHash = await hashPassword(password!);
    const existing = await User.findOne({ email: EMAIL });
    if (existing) {
      existing.passwordHash = passwordHash;
      await existing.save();
      console.log(`[seed:e2e] Reset password for ${USERNAME}`);
    } else {
      await User.create({
        name: "E2E Land Owner",
        username: USERNAME,
        email: EMAIL,
        emailVerifiedAt: new Date(),
        passwordHash,
        role: UserRole.LAND_OWNER,
        verificationStatus: VerificationStatus.APPROVED,
      });
      console.log(`[seed:e2e] Created ${USERNAME} (${EMAIL})`);
    }
  }

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error("[seed:e2e] Failed:", err);
  process.exit(1);
});
