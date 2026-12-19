import type { Metadata } from "next";
import "@embota/ui/globals.css";
import { Geist, Geist_Mono } from "next/font/google";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { ThemeProvider } from "@/components/theme-provider";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://embota.com"),
  title: {
    default: "embota — Turborepo monorepo boilerplate",
    template: "%s — embota",
  },
  description:
    "A batteries-included Turborepo monorepo template with Next.js 16, Tailwind CSS v4, shadcn/ui, Clerk auth, and a Convex backend. Demo pages included (landing, FAQ, pricing).",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    title: "embota — Turborepo monorepo boilerplate",
    description:
      "Monorepo template for Next.js 16, Tailwind 4, shadcn/ui, Clerk, and Convex. Mock site for demo purposes.",
    type: "website",
    url: "https://embota.com/",
    siteName: "embota",
  },
  twitter: {
    card: "summary_large_image",
    title: "embota — Turborepo monorepo boilerplate",
    description:
      "Monorepo template with Next.js 16, Tailwind 4, shadcn/ui, Clerk, and Convex.",
  },
  icons: {
    icon: "/favicon.ico",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased bg-background text-foreground`}
      >
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
          storageKey="embota-theme"
        >
          <SiteHeader />
          {children}
          <SiteFooter />
        </ThemeProvider>
      </body>
    </html>
  );
}
