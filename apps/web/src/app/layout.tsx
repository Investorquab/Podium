import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/Logo";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Podium · payouts to any bank, approved on Stellar", template: "%s · Podium" },
  description:
    "Pay prizes, grants and contributors straight into local bank accounts from a Stellar multisig treasury. Two of you sign; each person uploads their bank QR.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="site-header">
          <div className="wrap">
            <Link href="/" className="brand" aria-label="Podium home">
              <Logo />
              Podium
            </Link>
            <nav className="nav" aria-label="Main">
              <Link href="/demo" prefetch={false}>
                Demo
              </Link>
              <Link href="/new">New treasury</Link>
            </nav>
            <span className="net-badge" title="Every transaction runs on Stellar testnet">
              Testnet
            </span>
          </div>
        </header>
        <main>{children}</main>
        <footer className="site-footer">
          <div className="wrap spread">
            <span>
              Podium runs on Stellar testnet. Bank payouts use Gaian&apos;s sandbox, where the bank
              deposit is simulated.
            </span>
            <span>Not audited by a third party.</span>
          </div>
        </footer>
      </body>
    </html>
  );
}
