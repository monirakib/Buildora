import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Forgot your password",
  description: "Get a link by email to choose a new Buildora password.",
  robots: { index: false, follow: false },
};

export default function ForgotPasswordLayout({ children }: { children: React.ReactNode }) {
  return children;
}
