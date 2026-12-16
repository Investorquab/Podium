import type { LineStatus } from "@/lib/podium";

const MAP: Record<LineStatus, [string, string]> = {
  waiting: ["Waiting for details", "b-waiting"],
  confirmed: ["Bank confirmed", "b-ready"],
  wallet: ["Wallet confirmed", "b-ready"],
  paying: ["Paying", "b-paying"],
  processing: ["Paying", "b-paying"],
  paid: ["Paid", "b-paid"],
  claimable: ["Claimable", "b-claimable"],
  failed: ["Needs attention", "b-failed"],
  returned: ["Returned", "b-returned"],
};

export function LineBadge({ status }: { status: LineStatus }) {
  const [label, cls] = MAP[status];
  return <span className={`badge ${cls}`}>{label}</span>;
}

const RUN: Record<string, [string, string]> = {
  awaiting: ["Waiting for signatures", "b-waiting"],
  funding: ["Funding…", "b-paying"],
  funded: ["Approved and funded", "b-paid"],
  closed: ["Closed", "b-returned"],
  expired: ["Expired, nothing moved", "b-failed"],
};

/** Run status; a funded run also says how many of its payouts have gone out. */
export function RunBadge({
  status,
  sent,
  lines,
}: {
  status: string;
  sent?: number;
  lines?: number;
}) {
  if (status === "funded" && lines !== undefined && sent !== undefined) {
    const all = sent >= lines;
    return (
      <span className={`badge ${all ? "b-paid" : "b-paying"}`}>
        {all ? "Paid out" : `Funded · ${sent} of ${lines} sent`}
      </span>
    );
  }
  const [label, cls] = RUN[status] ?? [status, "b-ready"];
  return <span className={`badge ${cls}`}>{label}</span>;
}

/** A line counts as sent once its money has left the run: paid, or held for a wallet. */
export const SENT: LineStatus[] = ["paid", "claimable"];
