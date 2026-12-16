import "server-only";
import { GaianClient } from "@podium/gaian";
import { env } from "./env";

let client: GaianClient | null = null;

/** The Gaian client, or null when no key is configured (claims then fall back to wallet claims). */
export function gaian(): GaianClient | null {
  const e = env();
  if (!e.GAIAN_API_KEY || !e.GAIAN_API_SECRET) return null;
  if (!client)
    client = new GaianClient({
      baseUrl: e.GAIAN_BASE_URL,
      apiKey: e.GAIAN_API_KEY,
      secret: e.GAIAN_API_SECRET,
    });
  return client;
}

/** For tests. */
export function setGaian(c: GaianClient | null) {
  client = c;
}
