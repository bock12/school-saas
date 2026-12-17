import type { Metadata } from "next";
import "./globals.css";
import { ChunkLoadRecovery } from "@/components/chunk-load-recovery";

export const metadata: Metadata = {
  title: "SchoolSaaS — Multi-Tenant School Management Platform",
  description:
    "A complete SaaS solution for managing multiple schools with isolated data, role-based access, and powerful administrative tools.",
  keywords: ["school management", "SaaS", "multi-tenant", "education", "ERP"],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased dark" suppressHydrationWarning>
      <body className="min-h-full flex flex-col" suppressHydrationWarning>
        <ChunkLoadRecovery />
        {children}
      </body>
    </html>
  );
}
