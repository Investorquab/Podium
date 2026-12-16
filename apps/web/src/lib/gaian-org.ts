import "server-only";
import { gaian } from "./gaian";
import { getOrg, setGaianUser, UserError } from "./podium";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Sandbox only: register the organisation as a Gaian payer and pass KYC
 * with Gaian's test data. In production the organisation would complete
 * Gaian's hosted KYC (and KYB above the self-serve limit) instead.
 */
export async function connectGaianSandbox(orgId: string) {
  const g = gaian();
  if (!g) throw new UserError("This server has no Gaian key", 503);
  if (!g.isSandbox) throw new UserError("Test KYC is only possible in Gaian's sandbox", 400);
  const org = await getOrg(orgId);
  if (!org) throw new UserError("Organisation not found", 404);
  if (org.gaian_user_id) return { userId: org.gaian_user_id, already: true };
  const { userId } = await g.createUser();
  await g.submitKyc(userId, {
    email: `podium+${orgId.toLowerCase()}@example.com`,
    firstName: "Podium",
    lastName: "Sandbox Payer",
    dateOfBirth: "1990-01-01",
    nationality: "VN",
    type: "PASSPORT",
    nationalId: "C1234567",
    expiryDate: "2031-01-01",
    addressLine1: "1 Test Street",
    city: "Hanoi",
    countryOfResidence: "VN",
    occupation: "OCC3",
  });
  let markets: Record<string, { status: string }> = {};
  for (let i = 0; i < 10; i++) {
    markets = await g.markets(userId);
    if (markets.VN?.status === "APPROVED") break;
    await sleep(2000);
  }
  await setGaianUser(orgId, userId);
  return {
    userId,
    markets: Object.fromEntries(Object.entries(markets).map(([k, v]) => [k, v.status])),
  };
}
