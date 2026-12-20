import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Seats",
  description: "Small event signup app with capacity and waitlist",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="top">
          <Link href="/" className="logo">Seats</Link>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
