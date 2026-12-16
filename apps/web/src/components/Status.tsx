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
  funding: ["Releasing", "b-paying"],
  funded: ["Approved and funded", "b-paid"],
  closed: ["Closed", "b-returned"],
  expired: ["Expired, nothing moved", "b-failed"],
};

export function RunBadge({ status }: { status: string }) {
  const [label, cls] = RUN[status] ?? [status, "b-ready"];
  return <span className={`badge ${cls}`}>{label}</span>;
}
