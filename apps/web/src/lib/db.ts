import "server-only";
import { env } from "./env";

export interface Db {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  close(): Promise<void>;
}

/** Numbered migrations: a running deployment upgrades in place. Never edit one that shipped. */
export const MIGRATIONS: string[] = [
  `create table orgs (
     id text primary key,
     name text not null,
     treasury text not null unique,
     threshold int not null,
     admin_token_hash text not null,
     is_demo boolean not null default false,
     gaian_user_id text,
     created_at timestamptz not null default now()
   );
   create table signers (
     org_id text not null references orgs(id) on delete cascade,
     public_key text not null,
     weight int not null,
     role text not null,
     name text not null default '',
     position int not null default 0,
     primary key (org_id, public_key)
   );
   create table runs (
     id text primary key,
     org_id text not null references orgs(id) on delete cascade,
     number int not null,
     title text not null,
     status text not null,
     total text not null,
     payout_public text not null unique,
     payout_secret_enc text not null,
     fund_xdr text not null,
     expires_at timestamptz not null,
     claim_deadline timestamptz not null,
     open_tx text,
     fund_tx text,
     close_tx text,
     created_at timestamptz not null default now(),
     unique (org_id, number)
   );
   create table approvals (
     run_id text not null references runs(id) on delete cascade,
     signer text not null,
     signed_xdr text,
     declined boolean not null default false,
     created_at timestamptz not null default now(),
     primary key (run_id, signer)
   );
   create table lines (
     id text primary key,
     run_id text not null references runs(id) on delete cascade,
     position int not null,
     name text not null,
     team text,
     amount text not null,
     claim_token_hash text not null unique,
     claim_token_enc text not null,
     status text not null,
     country text,
     qr_string text,
     bank_name text,
     holder text,
     account_hint text,
     fiat_amount numeric,
     fiat_currency text,
     settlement_amount text,
     gaian_order_id text,
     gaian_status text,
     stellar_tx text,
     wallet text,
     claimable_id text,
     error text,
     updated_at timestamptz not null default now()
   );
   create table events (
     id bigserial primary key,
     org_id text not null,
     run_id text,
     line_id text,
     kind text not null,
     detail jsonb not null default '{}'::jsonb,
     tx_hash text,
     created_at timestamptz not null default now()
   );
   create index events_org on events(org_id, id desc);
   create index lines_run on lines(run_id, position);`,
  // The Stellar transaction a line is waiting on, recorded before it is
  // submitted, and when it stops being able to land.
  `alter table lines add column pending_until timestamptz`,
  // Rate receipt: a market reference (Reflector) recorded when the bank payout is quoted.
  `alter table lines add column ref_rate text;
   alter table lines add column ref_at timestamptz`,
];

async function migrate(db: Db) {
  await db.query(
    "create table if not exists schema_migrations (version int primary key, applied_at timestamptz not null default now())",
  );
  const done = new Set(
    (await db.query<{ version: number }>("select version from schema_migrations")).map(
      (r) => r.version,
    ),
  );
  for (const [i, sql] of MIGRATIONS.entries()) {
    const v = i + 1;
    if (done.has(v)) continue;
    for (const stmt of sql
      .split(/;\s*\n/)
      .map((s) => s.trim())
      .filter(Boolean))
      await db.query(stmt);
    await db.query("insert into schema_migrations (version) values ($1)", [v]);
  }
}

async function open(): Promise<Db> {
  const url = env().DATABASE_URL;
  if (url) {
    const { default: postgres } = await import("postgres");
    const sql = postgres(url, { max: 5, prepare: false });
    return {
      query: async <T>(q: string, p: unknown[] = []) =>
        (await sql.unsafe(q, p as never[])) as unknown as T[],
      close: () => sql.end(),
    };
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const dir = env().PGLITE_DIR;
  if (dir !== "memory://") (await import("node:fs")).mkdirSync(dir, { recursive: true });
  const pg = dir === "memory://" ? new PGlite() : new PGlite(dir);
  return {
    query: async <T>(q: string, p: unknown[] = []) => (await pg.query<T>(q, p)).rows,
    close: () => pg.close(),
  };
}

const g = globalThis as unknown as { __podiumDb?: Promise<Db> };

export function db(): Promise<Db> {
  if (!g.__podiumDb) {
    g.__podiumDb = open().then(async (d) => {
      await migrate(d);
      return d;
    });
    g.__podiumDb.catch(() => {
      g.__podiumDb = undefined;
    });
  }
  return g.__podiumDb;
}

/** For tests: start from an empty database. */
export async function resetDb() {
  if (g.__podiumDb) await (await g.__podiumDb).close().catch(() => {});
  g.__podiumDb = undefined;
}
