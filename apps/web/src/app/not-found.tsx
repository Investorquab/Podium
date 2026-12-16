import Link from "next/link";

export default function NotFound() {
  return (
    <div className="wrap page-head stack" style={{ maxWidth: 560 }}>
      <h1>This link does not lead anywhere</h1>
      <p className="muted">
        Claim and approval links are long and private. Check that the whole link was copied, or ask
        the organiser to send it again.
      </p>
      <p>
        <Link href="/">Back to Podium</Link>
      </p>
    </div>
  );
}
