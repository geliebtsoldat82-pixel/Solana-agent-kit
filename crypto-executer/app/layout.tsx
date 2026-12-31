import type { Metadata } from "next";
import { Fraunces, Source_Sans_3 } from "next/font/google";
import { BufferPolyfill } from "@/components/BufferPolyfill";
import "./globals.css";

const display = Fraunces({
  subsets: ["latin"],
  variable: "--font-display",
});

const sans = Source_Sans_3({
  subsets: ["latin"],
  variable: "--font-sans",
});

export const metadata: Metadata = {
  title: "crypto-Executer",
  description: "Queue Solana actions, simulate them, and execute only after you confirm.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${display.variable} ${sans.variable}`}>
        <BufferPolyfill />
        {children}
      </body>
    </html>
  );
}
