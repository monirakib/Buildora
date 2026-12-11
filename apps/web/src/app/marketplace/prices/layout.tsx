import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Price watch",
  description: "Watch material prices and compare suppliers by the delivered cost to your plot.",
  /* An authenticated surface — nothing for a search engine to hold. */
  robots: { index: false, follow: false },
};

export default function PriceWatchLayout({ children }: { children: React.ReactNode }) {
  return children;
}
