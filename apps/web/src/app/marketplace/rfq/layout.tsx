import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Requests for quotes",
  description: "Ask suppliers near your plot to quote on a list of materials.",
  /* An authenticated surface — nothing for a search engine to hold. */
  robots: { index: false, follow: false },
};

export default function RfqLayout({ children }: { children: React.ReactNode }) {
  return children;
}
