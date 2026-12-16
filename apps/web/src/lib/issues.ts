/** Plain-language validation messages for people, not field paths. */
const FIELD: Record<string, string> = {
  title: "Title",
  name: "Name",
  team: "Team",
  amount: "Amount",
  approvalHours: "Approval window",
  claimDays: "Claim window",
  publicKey: "Public key",
  role: "Role",
  weight: "Weight",
  threshold: "Signatures needed",
  treasury: "Treasury",
};

/** "lines.0.amount: Too small" becomes "Line 1, amount: Too small." */
export function issueText(i: { path: PropertyKey[]; message: string }): string {
  const parts: string[] = [];
  for (let k = 0; k < i.path.length; k++) {
    const seg = i.path[k];
    const next = i.path[k + 1];
    if (typeof next === "number" && typeof seg === "string") {
      parts.push(`${seg === "lines" ? "Line" : seg === "signers" ? "Signer" : seg} ${next + 1}`);
      k++;
    } else if (typeof seg === "string") parts.push(FIELD[seg] ?? seg);
  }
  const where = parts.join(", ");
  const msg = i.message.endsWith(".") ? i.message : `${i.message}.`;
  return where ? `${where}: ${msg}` : msg;
}
