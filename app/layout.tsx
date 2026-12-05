import type { Metadata, Viewport } from "next";
import { Inter, Inter_Tight, JetBrains_Mono } from "next/font/google";
import { ThemeProvider } from "@/components/providers/ThemeProvider";
import { themeBootScript } from "@/lib/theme";
import { AnalyticsProvider } from "@/components/providers/AnalyticsProvider";
import { ConsentSkin } from "@/components/clean/ConsentSkin";
import { profileJsonLd, site } from "@/content/site";
import "./globals.css";

const sans = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const display = Inter_Tight({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: {
    default: `${site.fullName} | ${site.tagline}`,
    template: `%s · ${site.fullName}`,
  },
  description: `${site.fullName} is a software engineer, game developer, web and AI developer based in ${site.location}. Explore his career as a clean portfolio or as a walkable 3D world.`,
  keywords: [
    "Dotan Veretzky",
    "Software Engineer",
    "Indie Game Developer",
    "Web Developer",
    "AI",
    "Full Stack Developer",
    "Israel",
    "Three.js",
    "React",
    "Next.js",
  ],
  authors: [{ name: site.fullName, url: site.url }],
  creator: site.fullName,
  other: {
    date: "2026-10-25T08:56:51+00:00",
  },
  openGraph: {
    type: "website",
    url: site.url,
    title: `${site.fullName} | ${site.tagline}`,
    description: `${site.fullName} is a software engineer, game developer, web and AI developer. A portfolio you can read or walk through.`,
    siteName: site.fullName,
  },
  twitter: {
    card: "summary_large_image",
    title: `${site.fullName} | ${site.tagline}`,
    description: `${site.fullName} is a software engineer, game developer, web and AI developer.`,
  },
  // ?v=2: Mini Dotan's face replaced the "D" icons; browsers cache icons hard.
  manifest: "/site.webmanifest?v=2",
  icons: {
    icon: [
      { url: "/favicon-32x32.png?v=2", sizes: "32x32", type: "image/png" },
      { url: "/favicon-16x16.png?v=2", sizes: "16x16", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png?v=2",
  },
  alternates: {
    canonical: site.url,
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f5f5" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
  ],
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${sans.variable} ${display.variable} ${mono.variable}`}
    >
      <head>
        <script id="theme-boot" dangerouslySetInnerHTML={{ __html: themeBootScript }} />
        {/* Shared consent core (same file in every GA site). UI is ConsentSkin. */}
        <script
          src="/consent.js"
          defer
          data-ga-id={site.services.gaId}
          data-ga-hosts="dotanv.vercel.app"
          data-own-hosts="dotanv.vercel.app,localhost,127.0.0.1,dotanv-dotanvgs-projects.vercel.app,dotanv-git-main-dotanvgs-projects.vercel.app,dotanv-git-staging-dotanvgs-projects.vercel.app,dotanv-*-dotanvgs-projects.vercel.app"
          data-manage-config="false"
          data-privacy-url="/privacy"
          data-prove-source-key={site.services.proveSourceApiKey}
          data-prove-source-version={site.services.proveSourceVersion}
        />
      </head>
      <body className="bg-canvas text-ink antialiased">
        <div id="dv-consent-root" />
        <noscript>
          <style>{`[data-scroll-reveal] { opacity: 1 !important; transform: none !important; }`}</style>
        </noscript>
        <ThemeProvider>
          {children}
          <ConsentSkin />
        </ThemeProvider>
        <AnalyticsProvider />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(profileJsonLd).replace(/</g, "\\u003c") }}
        />
      </body>
    </html>
  );
}
