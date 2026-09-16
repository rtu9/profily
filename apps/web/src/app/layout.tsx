import type { Metadata } from "next";
import "./globals.css";
import { Footer } from "@/components/footer";
import { Nav } from "@/components/nav";
import { branding } from "@/lib/branding";

export const metadata: Metadata = {
  title: branding.name,
  description: branding.tagline || branding.name,
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme={branding.defaultTheme}>
      <body className="min-h-screen bg-base-100 text-base-content flex flex-col">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:btn focus:btn-primary focus:fixed focus:top-2 focus:left-2 focus:z-50"
        >
          Skip to content
        </a>
        <Nav />
        <main id="main-content" className="grow">
          {children}
        </main>
        <Footer />
      </body>
    </html>
  );
}
