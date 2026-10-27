import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./per100-concept.css";
import "./per100-functional.css";
import { SiteFrame } from "@/components/per100/SiteFrame";
import { PwaRegister } from "@/components/PwaRegister";

export const metadata: Metadata = {
  title: "PER100 — Basketball Intelligence",
  description: "Basketball intelligence at possession level. Official BX, canonical PBP and Game Flow.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icons/icon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" }
    ],
    apple: "/apple-touch-icon.png"
  },
  appleWebApp: { capable: true, title: "PER100", statusBarStyle: "black-translucent" }
};

export const viewport: Viewport = {
  themeColor: "#22c55e",
  width: "device-width",
  initialScale: 1
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru">
      <body>
        <PwaRegister />
        <SiteFrame>{children}</SiteFrame>
      </body>
    </html>
  );
}
