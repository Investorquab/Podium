import Link from "next/link";
import { getI18n } from "@/i18n/server";

export default async function NotFound() {
  const { t } = await getI18n();
  return (
    <div className="wrap page-head stack" style={{ maxWidth: 560 }}>
      <h1>{t.notFound.title}</h1>
      <p className="muted">{t.notFound.body}</p>
      <p>
        <Link href="/">{t.notFound.back}</Link>
      </p>
    </div>
  );
}
