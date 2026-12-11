"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import QRCode from "qrcode";
import { ArrowLeft, Copy, Mail, Printer, ShieldCheck } from "lucide-react";
import { MAX_CERTIFICATE_SENDS, type ProgressCertificate } from "@buildora/shared";
import {
  issueCertificate,
  listCertificates,
  revokeCertificate,
  sendCertificate,
} from "@/lib/apiCertificate";
import { isNotVisible } from "@/lib/api";
import { useSession } from "@/store/useSession";
import { CertificateBody } from "@/components/project/CertificateBody";
import { formatDate } from "@/components/app/projectStatus";
import { ListSkeleton } from "@/components/ui/Skeleton";
import { Alert } from "@/components/ui/Alert";

/**
 * The owner's progress certificates.
 *
 * Issuing one freezes today's figures and seals them on the server. The page
 * then prints it like the inspection report (through the browser, so "Save as
 * PDF" works with no PDF library) with a QR code in the corner. The bank's
 * officer scans it and lands on /c/<code>, which checks the certificate
 * against the escrow ledger at that moment.
 */
export default function CertificatePage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const token = useSession((s) => s.token);
  const bootstrapped = useSession((s) => s.bootstrapped);
  const user = useSession((s) => s.user);

  const [certs, setCerts] = useState<ProgressCertificate[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [qr, setQr] = useState<{ dataUrl: string; url: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [notOwner, setNotOwner] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const list = await listCertificates(token, params.id);
      setCerts(list);
      // Keep the current choice; otherwise show the newest one still in force.
      setSelectedId(
        (current) =>
          (current && list.some((c) => c.id === current) ? current : null) ??
          list.find((c) => !c.revokedAt)?.id ??
          list[0]?.id ??
          null
      );
    } catch (err) {
      if (isNotVisible(err)) setNotOwner(true);
      else setError(err instanceof Error ? err.message : "Couldn't load certificates");
    } finally {
      setLoading(false);
    }
  }, [token, params.id]);

  useEffect(() => {
    if (!mounted || !bootstrapped) return;
    if (!token || !user) {
      router.replace("/auth");
      return;
    }
    load();
  }, [bootstrapped, mounted, token, user, router, load]);

  const selected = certs.find((c) => c.id === selectedId) ?? null;

  // The QR code is drawn in the browser, so it always points at wherever the
  // app is actually being served from.
  useEffect(() => {
    if (!selected) {
      setQr(null);
      return;
    }
    const url = `${window.location.origin}/c/${selected.code}`;
    let cancelled = false;
    QRCode.toDataURL(url, { margin: 1, width: 240 })
      .then((dataUrl) => {
        if (!cancelled) setQr({ dataUrl, url });
      })
      .catch(() => {
        if (!cancelled) setQr(null);
      });
    return () => {
      cancelled = true;
    };
  }, [selected]);

  /** Runs an action and reloads; resolves true when it worked. */
  async function run(fn: () => Promise<unknown>, done?: string): Promise<boolean> {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await fn();
      if (done) setNotice(done);
      await load();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't work");
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (!mounted || loading) {
    return <ListSkeleton rows={3} className="p-10" />;
  }
  if (notOwner) {
    return (
      <p className="p-10 text-center text-sm text-stone-500">
        Only the project&apos;s owner can issue progress certificates.
      </p>
    );
  }

  return (
    <div className="min-h-screen bg-white text-stone-900">
      {/* Everything screen-only is `print:hidden`, so the paper shows the certificate alone. */}
      <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-stone-200 bg-white px-6 py-3 print:hidden">
        <Link
          href={`/projects/${params.id}`}
          className="inline-flex items-center gap-1.5 text-sm font-bold text-stone-600 transition hover:text-stone-900"
        >
          <ArrowLeft className="h-4 w-4" /> Back to project
        </Link>
        {selected && !selected.revokedAt && (
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-full bg-stone-900 px-6 py-2.5 text-sm font-bold text-white transition hover:bg-stone-700"
          >
            <Printer className="h-4 w-4" /> Print / Save as PDF
          </button>
        )}
      </div>

      <main className="mx-auto max-w-3xl px-5 py-8 sm:px-8 print:px-0 print:py-0">
        <section className="print:hidden">
          <h1 className="text-2xl font-extrabold">Progress certificates</h1>
          <p className="mt-2 text-sm text-stone-600">
            A sealed statement of where the build stands, for a bank deciding on the next part of a
            loan. It lists your approvals, the stages an engineer has signed off and what has been
            paid from escrow. The officer scans its QR code to check it against the ledger on the
            day they read it, so a figure changed after printing shows up straight away.
          </p>

          {error && <Alert className="mt-4">{error}</Alert>}
          {notice && (
            <Alert tone="success" className="mt-4">
              {notice}
            </Alert>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const cert = await issueCertificate(token!, params.id);
                setSelectedId(cert.id);
              }, "Certificate issued. Print it or email it to your bank.")
            }
            className="mt-4 inline-flex items-center gap-2 rounded-full bg-amber-500 px-6 py-2.5 text-sm font-bold text-stone-950 transition hover:bg-amber-400 disabled:opacity-60"
          >
            <ShieldCheck className="h-4 w-4" /> {busy ? "Working…" : "Issue a certificate"}
          </button>

          {certs.length > 0 && (
            <ul className="mt-6 flex flex-col gap-2">
              {certs.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(c.id)}
                    className={`flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 text-left text-sm transition ${
                      c.id === selectedId
                        ? "border-amber-500 bg-amber-50"
                        : "border-stone-200 hover:bg-stone-50"
                    }`}
                  >
                    <span>
                      <span className="font-semibold">Issued {formatDate(c.issuedAt)}</span>
                      <span className="ml-2 font-mono text-xs text-stone-500">{c.code}</span>
                    </span>
                    <span className="text-xs text-stone-500">
                      {c.revokedAt ? (
                        <span className="font-bold text-rose-600">Revoked</span>
                      ) : (
                        `Sent ${c.sentTo.length} time${c.sentTo.length === 1 ? "" : "s"}`
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {selected && !selected.revokedAt && (
            <div className="mt-6 rounded-xl border border-stone-200 p-4">
              <p className="text-sm font-bold">Send to your bank</p>
              <form
                className="mt-2 flex flex-col gap-2 sm:flex-row"
                onSubmit={(e) => {
                  e.preventDefault();
                  run(
                    () => sendCertificate(token!, params.id, selected.id, { email: email.trim() }),
                    `Sent to ${email.trim()}.`
                  ).then((ok) => {
                    if (ok) setEmail("");
                  });
                }}
              >
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="loan.officer@bank.com.bd"
                  className="min-w-0 flex-1 rounded-full border border-stone-300 px-4 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={busy || selected.sentTo.length >= MAX_CERTIFICATE_SENDS}
                  className="inline-flex items-center justify-center gap-1.5 rounded-full bg-stone-900 px-5 py-2 text-sm font-bold text-white disabled:opacity-60"
                >
                  <Mail className="h-4 w-4" /> Email the link
                </button>
              </form>
              {selected.sentTo.length > 0 && (
                <p className="mt-2 text-xs text-stone-500">
                  Sent to {selected.sentTo.map((s) => s.email).join(", ")}.
                </p>
              )}

              <div className="mt-4 flex flex-wrap gap-2">
                {qr && (
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(qr.url);
                      setNotice("Link copied.");
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-stone-300 px-4 py-2 text-xs font-bold"
                  >
                    <Copy className="h-3.5 w-3.5" /> Copy the check link
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (!window.confirm("Revoke this certificate? Its link will say it's revoked."))
                      return;
                    run(
                      () => revokeCertificate(token!, params.id, selected.id),
                      "Certificate revoked."
                    );
                  }}
                  className="rounded-full border border-rose-300 px-4 py-2 text-xs font-bold text-rose-600 transition hover:bg-rose-50 disabled:opacity-60"
                >
                  Revoke
                </button>
              </div>
            </div>
          )}
        </section>

        {selected && (
          <div className="mt-8 border-t border-stone-200 pt-8 print:mt-0 print:border-0 print:pt-0">
            {selected.revokedAt && (
              <p className="mb-4 rounded-lg bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-700 print:hidden">
                Revoked on {formatDate(selected.revokedAt)}. Its link now says so.
              </p>
            )}
            <CertificateBody
              snapshot={selected.snapshot}
              code={selected.code}
              issuedAt={selected.issuedAt}
              qr={qr ?? undefined}
            />
          </div>
        )}
      </main>
    </div>
  );
}
