import type { Metadata } from "next";
import { Lexend, Noto_Sans_Myanmar } from "next/font/google";
import { APP_NAME, APP_TAGLINE } from "@/lib/brand";
import "./globals.css";

const lexend = Lexend({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-lexend",
});

const myanmar = Noto_Sans_Myanmar({
  subsets: ["myanmar"],
  weight: ["400", "500", "600"],
  variable: "--font-myanmar",
});

export const metadata: Metadata = {
  title: APP_NAME,
  description: `${APP_NAME}. ${APP_TAGLINE}`,
  icons: { icon: "/logo.svg" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${lexend.variable} ${myanmar.variable}`}>
      <body>{children}</body>
    </html>
  );
}
