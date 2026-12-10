import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Payments to review",
  description: "Payments the gateway confirmed that the platform did not apply.",
  /* An authenticated surface — nothing for a search engine to hold. */
  robots: { index: false, follow: false },
};

export default function AdminPaymentsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
