"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { BadgeCheck, CircleAlert } from "lucide-react";
import { resetPassword } from "@/lib/api";
import { Navbar } from "@/components/landing/Navbar";

/**
 * Where the "Choose a new password" button in the reset mail lands.
 *
 * The token in the URL is the proof of who is asking, so this page only needs
 * the new password. On success the API has already signed every device out, so
 * the next step is always the sign-in page.
 */

const inputClass =
  "block w-full rounded-xl border border-stone-300/80 bg-white/70 px-4 py-2.5 text-sm text-stone-900 placeholder-stone-400 backdrop-blur transition outline-none focus:border-amber-500 focus:bg-white/90 focus:ring-2 focus:ring-amber-400/30 dark:border-white/15 dark:bg-white/5 dark:text-slate-100 dark:placeholder-slate-500 dark:focus:bg-white/10";

function ResetPasswordInner() {
  const params = useSearchParams();
  const token = params.get("token");

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError("Use at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("The two passwords don't match.");
      return;
    }
    if (!token) return;

    setBusy(true);
    try {
      await resetPassword(token, password);
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-lg">
      <div className="rounded-3xl border border-white/50 bg-white/60 p-8 shadow-xl shadow-black/5 backdrop-blur-xl dark:border-white/10 dark:bg-white/5">
        {done ? (
          <div className="text-center">
            <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <BadgeCheck className="h-7 w-7" />
            </span>
            <h1 className="mt-5 text-2xl font-extrabold tracking-tight">Password changed</h1>
            <p className="mt-2 text-sm text-stone-600 dark:text-slate-400">
              You have been signed out everywhere. Sign in with your new password.
            </p>
            <div className="mt-7 flex justify-center">
              <Link href="/auth" className="rounded-full btn-primary px-6 py-2.5 text-sm">
                Sign in
              </Link>
            </div>
          </div>
        ) : !token ? (
          <div className="text-center">
            <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-red-500/15 text-red-600 dark:text-red-400">
              <CircleAlert className="h-7 w-7" />
            </span>
            <h1 className="mt-5 text-2xl font-extrabold tracking-tight">That link is incomplete</h1>
            <p className="mt-2 text-sm text-stone-600 dark:text-slate-400">
              Open the link from the email again, or ask for a new one.
            </p>
            <div className="mt-7 flex justify-center">
              <Link
                href="/forgot-password"
                className="rounded-full btn-primary px-6 py-2.5 text-sm"
              >
                Send me a new link
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <h1 className="text-2xl font-extrabold tracking-tight">Choose a new password</h1>
            <p className="mt-2 text-sm text-stone-600 dark:text-slate-400">
              At least 8 characters. This signs you out of every device.
            </p>

            <label htmlFor="password" className="mt-6 mb-1.5 block text-sm font-semibold">
              New password
            </label>
            <input
              id="password"
              type={show ? "text" : "password"}
              required
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={inputClass}
            />

            <label htmlFor="confirm" className="mt-4 mb-1.5 block text-sm font-semibold">
              Confirm new password
            </label>
            <input
              id="confirm"
              type={show ? "text" : "password"}
              required
              minLength={8}
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className={inputClass}
            />

            <label className="mt-3 flex items-center gap-2 text-sm text-stone-600 dark:text-slate-400">
              <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />
              Show passwords
            </label>

            {error && <p className="alert alert-danger mt-4">{error}</p>}

            <button
              type="submit"
              disabled={busy}
              className="mt-6 w-full rounded-full btn-primary px-6 py-2.5 text-sm disabled:opacity-60"
            >
              {busy ? "Saving…" : "Change password"}
            </button>
            <p className="mt-5 text-center text-sm">
              <Link
                href="/forgot-password"
                className="font-semibold text-amber-700 hover:underline dark:text-amber-400"
              >
                Link expired? Get a new one
              </Link>
            </p>
          </form>
        )}
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main className="flex-1 px-5 pt-28 pb-16 sm:px-8">
        {/* useSearchParams needs a Suspense boundary above it, or the whole
            route opts out of static rendering at build time. */}
        <Suspense fallback={null}>
          <ResetPasswordInner />
        </Suspense>
      </main>
    </div>
  );
}
