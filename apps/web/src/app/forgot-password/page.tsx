"use client";

import { useState } from "react";
import Link from "next/link";
import { MailCheck } from "lucide-react";
import { requestPasswordReset } from "@/lib/api";
import { Navbar } from "@/components/landing/Navbar";

/**
 * Step one of a forgotten password: say who you are, get a link by email.
 *
 * The API gives the same answer whether or not the account exists, so this page
 * can only ever say "if there is one, a mail is on its way" — it must not hint
 * at which usernames and addresses are registered.
 */

const inputClass =
  "block w-full rounded-xl border border-stone-300/80 bg-white/70 px-4 py-2.5 text-sm text-stone-900 placeholder-stone-400 backdrop-blur transition outline-none focus:border-amber-500 focus:bg-white/90 focus:ring-2 focus:ring-amber-400/30 dark:border-white/15 dark:bg-white/5 dark:text-slate-100 dark:placeholder-slate-500 dark:focus:bg-white/10";

export default function ForgotPasswordPage() {
  const [identifier, setIdentifier] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await requestPasswordReset(identifier.trim());
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main className="flex-1 px-5 pt-28 pb-16 sm:px-8">
        <div className="mx-auto w-full max-w-lg">
          <div className="rounded-3xl border border-white/50 bg-white/60 p-8 shadow-xl shadow-black/5 backdrop-blur-xl dark:border-white/10 dark:bg-white/5">
            {sent ? (
              <div className="text-center">
                <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                  <MailCheck className="h-7 w-7" />
                </span>
                <h1 className="mt-5 text-2xl font-extrabold tracking-tight">Check your email</h1>
                <p className="mt-2 text-sm text-stone-600 dark:text-slate-400">
                  If an account matches <b>{identifier.trim()}</b>, we have sent a link to choose a
                  new password. It works for one hour and only once.
                </p>
                <p className="mt-3 text-xs leading-relaxed text-stone-500 dark:text-slate-500">
                  Nothing arrived? Look in spam, and remember the mail only goes to an address you
                  confirmed in your account settings.
                </p>
                <div className="mt-7 flex justify-center">
                  <Link href="/auth" className="rounded-full btn-primary px-6 py-2.5 text-sm">
                    Back to sign in
                  </Link>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit}>
                <h1 className="text-2xl font-extrabold tracking-tight">Forgot your password?</h1>
                <p className="mt-2 text-sm text-stone-600 dark:text-slate-400">
                  Enter your email or username and we will send you a link to choose a new one.
                </p>

                <label htmlFor="identifier" className="mt-6 mb-1.5 block text-sm font-semibold">
                  Email or username
                </label>
                <input
                  id="identifier"
                  type="text"
                  required
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className={inputClass}
                />

                {error && <p className="alert alert-danger mt-4">{error}</p>}

                <button
                  type="submit"
                  disabled={busy}
                  className="mt-6 w-full rounded-full btn-primary px-6 py-2.5 text-sm disabled:opacity-60"
                >
                  {busy ? "Sending…" : "Send me a link"}
                </button>
                <p className="mt-5 text-center text-sm">
                  <Link
                    href="/auth"
                    className="font-semibold text-amber-700 hover:underline dark:text-amber-400"
                  >
                    Back to sign in
                  </Link>
                </p>
              </form>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
