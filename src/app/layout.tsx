import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "OnboardFlow · One prompt. Complete onboarding.",
  description:
    "Employee onboarding, secure self-service, and policy-based account provisioning.",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
