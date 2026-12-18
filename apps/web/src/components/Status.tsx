import { type Dict, f } from "@/i18n";
import type { LineStatus } from "@/lib/podium";

const LINE_CLASS: Record<LineStatus, string> = {
  waiting: "b-waiting",
  confirmed: "b-ready",
  wallet: "b-ready",
  paying: "b-paying",
  processing: "b-paying",
  paid: "b-paid",
  claimable: "b-claimable",
  failed: "b-failed",
  returned: "b-returned",
};

export function LineBadge({ status, t }: { status: LineStatus; t: Dict["status"] }) {
  return <span className={`badge ${LINE_CLASS[status]}`}>{t.line[status]}</span>;
}

const RUN_CLASS: Record<string, string> = {
  awaiting: "b-waiting",
  funding: "b-paying",
  funded: "b-paid",
  closed: "b-returned",
  expired: "b-failed",
};

/** Run status; a funded run also says how many of its payouts have gone out. */
export function RunBadge({
  status,
  sent,
  lines,
  t,
}: {
  status: string;
  sent?: number;
  lines?: number;
  t: Dict["status"];
}) {
  if (status === "funded" && lines !== undefined && sent !== undefined) {
    const all = sent >= lines;
    return (
      <span className={`badge ${all ? "b-paid" : "b-paying"}`}>
        {all ? t.paidOut : f(t.fundedSent, { sent, lines })}
      </span>
    );
  }
  const label = (t.run as Record<string, string>)[status] ?? status;
  return <span className={`badge ${RUN_CLASS[status] ?? "b-ready"}`}>{label}</span>;
}

/** A line counts as sent once its money has left the run: paid, or held for a wallet. */
export const SENT: LineStatus[] = ["paid", "claimable"];
