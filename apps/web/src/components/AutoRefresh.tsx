"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Refresh the page's server data while something is in progress. */
export function AutoRefresh({ ms = 4000, ping }: { ms?: number; ping?: string }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(async () => {
      if (ping) await fetch(ping, { method: "POST" }).catch(() => {});
      router.refresh();
    }, ms);
    return () => clearInterval(t);
  }, [router, ms, ping]);
  return null;
}
