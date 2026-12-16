import "server-only";
import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().optional(),
  PGLITE_DIR: z.string().default("./data/pglite"),
  OPERATOR_SECRET: z
    .string()
    .regex(/^S[A-Z2-7]{55}$/, "OPERATOR_SECRET must be a Stellar secret key")
    .optional(),
  KEY_ENCRYPTION_SECRET: z.string().min(32).optional(),
  PUBLIC_URL: z.string().url().default("http://localhost:3000"),
  GAIAN_BASE_URL: z.string().url().default("https://sandbox.gaian.network"),
  GAIAN_API_KEY: z.string().optional(),
  GAIAN_API_SECRET: z.string().optional(),
  GAIAN_WEBHOOK_SECRET: z.string().optional(),
  DEMO_SIGNER_SECRETS: z.string().optional(),
  CRON_SECRET: z.string().optional(),
});

export type Env = z.infer<typeof schema>;
let cached: Env | null = null;

export function env(): Env {
  if (!cached) cached = schema.parse(process.env);
  return cached;
}

export function requireEnv<K extends keyof Env>(key: K): NonNullable<Env[K]> {
  const v = env()[key];
  if (v === undefined || v === "") throw new Error(`${String(key)} is not configured`);
  return v as NonNullable<Env[K]>;
}

/** For tests: drop the cached environment. */
export function resetEnv() {
  cached = null;
}
