import type { Metadata } from "next";
import { NewTreasury } from "@/components/NewTreasury";
import { getI18n } from "@/i18n/server";

export const metadata: Metadata = { title: "New treasury" };

export default async function NewPage() {
  const { t } = await getI18n();
  return (
    <div className="wrap" style={{ maxWidth: 760 }}>
      <div className="page-head stack" style={{ "--gap": "8px" } as React.CSSProperties}>
        <h1>{t.newPage.title}</h1>
        <p className="muted">{t.newPage.intro}</p>
      </div>
      <NewTreasury />
    </div>
  );
}
