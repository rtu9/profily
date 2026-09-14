import type { Metadata } from "next";
import "./globals.css";
import { Nav } from "@/components/nav";
import { branding } from "@/lib/branding";
export const metadata: Metadata = { title: branding.name, description: branding.tagline };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dracula">
      <body className="min-h-screen bg-base-100 text-base-content">
        <Nav />
        <main>{children}</main>
      </body>
    </html>
  );
}
