import type { Metadata } from "next";

/**
 * The certificate check page. Its only security is that the code can't be
 * guessed, which is worth nothing if a crawler publishes it, so it is never
 * indexed and its preview card gives nothing away.
 */
export const metadata: Metadata = {
  title: "Check a progress certificate",
  description: "Checks a Buildora progress certificate against the project's escrow ledger.",
  robots: { index: false, follow: false, nocache: true },
};

export default function CertificateCheckLayout({ children }: { children: React.ReactNode }) {
  return children;
}
