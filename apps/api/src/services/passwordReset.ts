import { randomBytes } from "node:crypto";
import { NotificationType } from "@buildora/shared";
import { env } from "../config/env";
import { PasswordReset } from "../models/PasswordReset";
import { Session } from "../models/Session";
import { User } from "../models/User";
import { sha256Hex } from "../utils/hash";
import { isEmailConfigured, sendEmail, sendEmailOrThrow } from "./email";
import { hashPassword } from "./password";

/**
 * Getting back into an account after forgetting the password.
 *
 * The mechanism is the usual one: mail a single-use link to the address on file
 * and let whoever can open that mailbox choose a new password. Three choices
 * matter more than the mechanism:
 *
 * - **It never says whether an account exists.** The request always answers the
 *   same way, and the mail is sent after the answer, so neither the words nor
 *   the response time tell a stranger which emails or usernames are registered.
 * - **Only a confirmed address is mailed.** Elsewhere in this app an
 *   unconfirmed address receives nothing but its confirmation link, and the same
 *   rule applies here.
 * - **Choosing a new password ends every login.** If the password is being
 *   reset because someone else had it, they must not stay signed in.
 */

/** How long a reset link stays good. Short, because it opens the account. */
export const RESET_TTL_MINUTES = 60;

/** One link per account per minute, so a script cannot use us to mail-bomb an inbox. */
const MIN_GAP_MS = 60_000;

/**
 * Mails a reset link if the identifier matches an account with a confirmed
 * email. Says nothing about what it found; the caller always answers the same.
 */
export async function issuePasswordReset(identifier: string): Promise<void> {
  if (!isEmailConfigured()) {
    console.warn("[password-reset] no mail route configured, cannot send a reset link");
    return;
  }

  // Same lookup as sign-in: email or username, both stored lowercase.
  const login = identifier.trim().toLowerCase();
  const user = await User.findOne({ $or: [{ email: login }, { username: login }] });
  if (!user || !user.emailVerifiedAt) return;

  const latest = await PasswordReset.findOne({ user: user._id })
    .sort({ createdAt: -1 })
    .select("createdAt")
    .lean();
  if (latest && Date.now() - latest.createdAt.getTime() < MIN_GAP_MS) return;

  const token = randomBytes(32).toString("hex");
  // Only the newest link works: an older one in another mailbox tab is now dead.
  await PasswordReset.deleteMany({ user: user._id });
  await PasswordReset.create({
    user: user._id,
    tokenHash: sha256Hex(token),
    expiresAt: new Date(Date.now() + RESET_TTL_MINUTES * 60_000),
  });

  try {
    await sendEmailOrThrow({
      to: user.email,
      toName: user.name,
      subject: "Reset your Buildora password",
      accent: "password",
      text: `Someone asked to reset the password for your Buildora account. If that was you, choose a new one with the button below.\n\nIf it wasn't you, ignore this email. Your password stays exactly as it is.`,
      // Absolute: the link is opened from a mailbox, where the API's own address means nothing.
      link: `${env.WEB_BASE_URL}/reset-password?token=${token}`,
      linkLabel: "Choose a new password",
      meta: `Link expires in ${RESET_TTL_MINUTES} minutes · Single use`,
      category: NotificationType.SYSTEM,
    });
  } catch (err) {
    // Nobody received this link, so do not leave it (or its one-minute wait) behind.
    await PasswordReset.deleteMany({ user: user._id }).catch(() => null);
    console.error("[password-reset] couldn't send:", err instanceof Error ? err.message : err);
  }
}

export type ResetResult = { ok: true } | { ok: false; reason: "invalid" | "expired" };

/**
 * Sets the new password for whoever holds a valid link, and signs everyone out.
 *
 * The link is claimed with one atomic delete, so two requests carrying the same
 * token cannot both succeed.
 */
export async function consumePasswordReset(
  token: string,
  newPassword: string
): Promise<ResetResult> {
  const record = await PasswordReset.findOneAndDelete({ tokenHash: sha256Hex(token) });
  if (!record) return { ok: false, reason: "invalid" };
  // The database's own expiry sweep runs about once a minute, so check the date.
  if (record.expiresAt.getTime() < Date.now()) return { ok: false, reason: "expired" };

  const user = await User.findById(record.user).select("+passwordHash");
  if (!user) return { ok: false, reason: "invalid" };

  user.passwordHash = await hashPassword(newPassword);
  await user.save();

  // Any other outstanding link, and every login, dies with the old password.
  await PasswordReset.deleteMany({ user: user._id });
  await Session.updateMany(
    { user: user._id, revokedAt: { $exists: false } },
    { $set: { revokedAt: new Date() } }
  );

  // Best effort: tell the owner, in case it was not them.
  void sendEmail({
    to: user.email,
    toName: user.name,
    subject: "Your Buildora password was changed",
    accent: "password",
    text: `The password for your Buildora account was just changed using a reset link, and you were signed out everywhere.\n\nIf that was you, there is nothing more to do. If it wasn't, reset your password again straight away and contact us.`,
    category: NotificationType.SYSTEM,
  });

  return { ok: true };
}
