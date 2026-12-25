import type { Metadata } from "next";
import { Fraunces, Inter } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "XploR XR Secret Santa",
  description: "Club Secret Santa portal for XploR XR, VNR VJIET.",
  openGraph: {
    title: "XploR XR Secret Santa",
    description: "Club Secret Santa portal for XploR XR, VNR VJIET.",
    type: "website",
  },
  robots: {
    index: false,
    follow: false,
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${fraunces.variable} ${inter.variable}`}>
      <body className="min-h-[100dvh] overflow-x-hidden bg-night font-sans text-cream antialiased">
        <main>{children}</main>
      </body>
    </html>
  );
}
