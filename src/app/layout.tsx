import type { Metadata, Viewport } from "next";
import { Fraunces, Inter, Geist_Mono } from "next/font/google";
import "./globals.css";
import { SmoothScroll } from "@/components/motion/SmoothScroll";
import { Navbar } from "@/components/ui/Navbar";
import { Footer } from "@/components/ui/Footer";
import { ConciergeDock } from "@/components/concierge/ConciergeDock";
import { OnboardingTour } from "@/components/onboarding/OnboardingTour";
import { RegisterSW } from "@/components/pwa/RegisterSW";
import { SessionProviderWrapper } from "@/components/auth/SessionProviderWrapper";
import { WorkspaceSync } from "@/components/workspace/WorkspaceSync";
import { isDemoMode } from "@/lib/providers";

const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  // Variable font: omit `weight` so the full wght range is available; `opsz`
  // adds optical sizing. (Next/Turbopack rejects combining weight[] + axes.)
  axes: ["opsz"],
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "Lotline — Property intelligence for real estate agents",
    template: "%s · Lotline",
  },
  description:
    "Pull comps, property tax, full property details, investment math, and a damage & remodel cost estimate for any home — in one cinematic workspace.",
  metadataBase: new URL("https://lotline.example"),
  openGraph: {
    title: "Lotline — Property intelligence for real estate agents",
    description:
      "Comps, taxes, property details, investment math, and remodel estimates in one place.",
    type: "website",
  },
};

// Dark theme-color so the mobile browser chrome / PWA shell matches the
// ink-950 app background (globals.css: --color-ink-950 = #06080c).
export const viewport: Viewport = {
  themeColor: "#06080c",
  colorScheme: "dark",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const demo = isDemoMode();
  return (
    <html
      lang="en"
      className={`${fraunces.variable} ${inter.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-ink-950 text-paper">
        <SessionProviderWrapper>
          <WorkspaceSync />
          <SmoothScroll>
            <Navbar demo={demo} />
            <main className="flex-1">{children}</main>
            <Footer />
            <ConciergeDock />
            <OnboardingTour />
            <RegisterSW />
          </SmoothScroll>
        </SessionProviderWrapper>
      </body>
    </html>
  );
}
