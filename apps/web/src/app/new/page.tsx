import type { Metadata } from "next";
import { NewTreasury } from "@/components/NewTreasury";

export const metadata: Metadata = { title: "New treasury" };

export default function NewPage() {
  return (
    <div className="wrap" style={{ maxWidth: 760 }}>
      <div className="page-head stack" style={{ "--gap": "8px" } as React.CSSProperties}>
        <h1>Set up a treasury that needs two of you</h1>
        <p className="muted">
          Podium creates a Stellar account, adds your signers, then switches its own key off. From
          then on, only your signers together can move money: the network checks it, not Podium.
        </p>
      </div>
      <NewTreasury />
    </div>
  );
}
