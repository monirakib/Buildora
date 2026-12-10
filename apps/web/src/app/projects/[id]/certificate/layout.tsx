import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Progress certificate",
  description: "A sealed, printable statement of this project's progress for a bank.",
  /* An authenticated surface — nothing for a search engine to hold. */
  robots: { index: false, follow: false },
};

export default function CertificateLayout({ children }: { children: React.ReactNode }) {
  return children;
}
