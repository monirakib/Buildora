"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { AlertTriangle, Lock, ShieldCheck, ShieldX } from "lucide-react";
import type { PublicCertificate } from "@buildora/shared";
import { fetchPublicCertificate } from "@/lib/apiCertificate";
import { CertificateBody } from "@/components/project/CertificateBody";
import { formatBdt, formatDate } from "@/components/app/projectStatus";
import { ListSkeleton } from "@/components/ui/Skeleton";

/**
 * What a loan officer sees after scanning a certificate's QR code.
 *
 * No login: the officer has no Buildora account. The server re-checks the
 * certificate every time this loads, so the banner is about the ledger right
 * now: VALID (sealed, and every stage it lists as paid is still paid),
 * REVOKED (the owner withdrew it) or INVALID (something was changed).
 */
export default function CertificateCheckPage() {
  const params = useParams<{ code: string }>();
  const [cert, setCert] = useState<PublicCertificate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchPublicCertificate(params.code)
      .then(setCert)
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, [params.code]);

  if (loading) {
    return (
      <main className="grid min-h-screen place-items-center bg-stone-100">
        <ListSkeleton rows={3} />
      </main>
    );
  }

  if (error || !cert) {
    return (
      <main className="grid min-h-screen place-items-center bg-stone-100 px-6">
        <div className="text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-stone-500/10">
            <Lock className="h-5 w-5 text-stone-500" />
          </span>
          <p className="mt-4 font-bold text-stone-900">Certificate not found</p>
          <p className="mt-1 text-sm text-stone-600">
            {error ?? "Check the code was typed exactly as printed."}
          </p>
        </div>
      </main>
    );
  }

  const { check } = cert;
  const banner =
    check.verdict === "VALID"
      ? {
          Icon: ShieldCheck,
          tone: "border-emerald-300 bg-emerald-50 text-emerald-900",
          title: "Valid",
          body: "This certificate is exactly as issued, and every stage it lists as paid is still paid in the escrow ledger.",
        }
      : check.verdict === "REVOKED"
        ? {
            Icon: AlertTriangle,
            tone: "border-amber-300 bg-amber-50 text-amber-900",
            title: "Revoked",
            body: `The owner withdrew this certificate${cert.revokedAt ? ` on ${formatDate(cert.revokedAt)}` : ""}. Ask them for a current one.`,
          }
        : {
            Icon: ShieldX,
            tone: "border-rose-300 bg-rose-50 text-rose-900",
            title: "Does not check out",
            body: "Don't rely on this certificate. What it says no longer matches the records it was issued from.",
          };

  return (
    <main className="min-h-screen bg-stone-100 px-4 py-8 sm:px-8">
      <div className="mx-auto w-full max-w-3xl">
        <section className={`rounded-2xl border p-5 ${banner.tone}`}>
          <div className="flex items-start gap-3">
            <banner.Icon className="mt-0.5 h-6 w-6 shrink-0" />
            <div className="min-w-0">
              <p className="text-lg font-extrabold">{banner.title}</p>
              <p className="mt-1 text-sm">{banner.body}</p>
              {check.problems.length > 0 && (
                <ul className="mt-2 list-disc pl-5 text-sm">
                  {check.problems.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              )}
              <p className="mt-2 text-xs opacity-80">
                Checked {new Date(cert.checkedAt).toLocaleString()}.
                {check.verdict === "VALID" && check.releasedSince > 0 && (
                  <>
                    {" "}
                    Since it was issued, {check.releasedSince} more stage
                    {check.releasedSince === 1 ? " has" : "s have"} been paid: the ledger now shows{" "}
                    {formatBdt(check.releasedBdtNow)} released.
                  </>
                )}
              </p>
            </div>
          </div>
        </section>

        <div className="mt-6 rounded-2xl bg-white p-5 shadow-sm sm:p-8">
          <CertificateBody snapshot={cert.snapshot} code={cert.code} issuedAt={cert.issuedAt} />
        </div>
      </div>
    </main>
  );
}
