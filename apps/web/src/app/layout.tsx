import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/Logo";
import { I18nProvider, LangSwitch } from "@/i18n/client";
import { getI18n } from "@/i18n/server";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Podium · payouts to any bank, approved on Stellar", template: "%s · Podium" },
  description:
    "Pay prizes, grants and contributors straight into local bank accounts from a Stellar multisig treasury. Two of you sign; each person uploads their bank QR.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { lang, t } = await getI18n();
  const { claimForm, sign, copy, action, newTreasury, runEditor } = t;
  return (
    <html lang={lang}>
      <body>
        <I18nProvider lang={lang} t={{ claimForm, sign, copy, action, newTreasury, runEditor }}>
          <header className="site-header">
            <div className="wrap">
              <Link href="/" className="brand" aria-label={t.layout.home}>
                <Logo />
                Podium
              </Link>
              <nav className="nav" aria-label="Main">
                <Link href="/demo" prefetch={false}>
                  {t.layout.demo}
                </Link>
                <Link href="/new">{t.layout.newTreasury}</Link>
              </nav>
              <div className="header-end">
                <LangSwitch lang={lang} label={t.layout.language} />
                <span className="net-badge" title={t.layout.testnetTitle}>
                  {t.layout.testnet}
                </span>
              </div>
            </div>
          </header>
          <main>{children}</main>
          <footer className="site-footer">
            <div className="wrap spread">
              <span>{t.layout.footerSandbox}</span>
              <span>{t.layout.footerAudit}</span>
            </div>
          </footer>
        </I18nProvider>
      </body>
    </html>
  );
}
