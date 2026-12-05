import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Research Agent",
  description: "Evidence-linked user research from Reddit and uploaded feedback, with a research-grounded UI/UX audit.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <header className="border-b border-line bg-surface print:hidden">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
            <Link href="/" className="flex items-center gap-2 font-bold">
              <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="10" cy="10" r="6.5" fill="none" stroke="var(--accent)" strokeWidth="2.5" />
                <path d="M15 15l6 6" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round" />
                <path d="M7 11.5l2-2.5 2 2 2-3" fill="none" stroke="var(--ink)" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
              Research Agent
            </Link>
            <span className="hint hidden sm:inline">Secondary + primary research · UI/UX audit</span>
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 print:max-w-none print:p-0">{children}</main>
      </body>
    </html>
  );
}
