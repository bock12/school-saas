import type { Metadata } from "next";
import Script from "next/script";
import "./globals.css";
import { ChunkLoadRecovery } from "@/components/chunk-load-recovery";
import { GoogleMapsQuotaGuard } from "@/components/maps/GoogleMapsQuotaGuard";
import { ThemeProvider } from "@/components/theme-provider";

export const metadata: Metadata = {
  title: "SchoolSaaS — Multi-Tenant School Management Platform",
  description:
    "A complete SaaS solution for managing multiple schools with isolated data, role-based access, and powerful administrative tools.",
  keywords: ["school management", "SaaS", "multi-tenant", "education", "ERP"],
};

const THEME_INIT_SCRIPT = `(function(){try{var k='schoolsaas-theme';var s=localStorage.getItem(k);var t=(s==='light'||s==='dark')?s:(window.matchMedia('(prefers-color-scheme: light)').matches?'light':'dark');var r=document.documentElement;r.setAttribute('data-theme',t);r.setAttribute('data-bs-theme',t);r.classList.toggle('dark',t==='dark');r.classList.toggle('light',t==='light');r.style.colorScheme=t;}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased dark" suppressHydrationWarning>
      <body className="min-h-full flex flex-col" suppressHydrationWarning>
        <Script
          id="schoolsaas-theme-init"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }}
        />
        <ChunkLoadRecovery />
        <GoogleMapsQuotaGuard />
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
