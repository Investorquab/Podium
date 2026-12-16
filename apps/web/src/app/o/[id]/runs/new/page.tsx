import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { RunEditor } from "@/components/RunEditor";
import { isAdmin } from "@/lib/auth";
import { getOrg } from "@/lib/podium";
import { readTreasury } from "@/lib/stellar";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "New payout run", robots: { index: false } };

export default async function NewRunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const org = await getOrg(id);
  if (!org) notFound();
  if (!(await isAdmin(org.id))) redirect(`/o/${org.id}`);
  const chain = await readTreasury(org.treasury);
  return (
    <div className="wrap" style={{ maxWidth: 820 }}>
      <div className="page-head stack" style={{ "--gap": "8px" } as React.CSSProperties}>
        <p className="small muted">{org.name}</p>
        <h1>New payout run</h1>
        <p className="muted">
          List who gets what in USDC. Your signers approve the total once; each person then picks
          their bank or wallet from their own link.
        </p>
      </div>
      <RunEditor orgId={org.id} balance={chain.usdc} />
    </div>
  );
}
