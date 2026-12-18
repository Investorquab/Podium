/**
 * Run tasks that share a key one after another, in the order they arrive.
 *
 * Two payments from the same Stellar account built at the same time carry
 * the same sequence number, and the network refuses the second
 * (tx_bad_seq). Each run's payout account, and the operator account that
 * opens them, therefore sends one transaction at a time. The queues live on
 * globalThis so every route of this server process shares them; Podium runs
 * as one process (see deploy/), like its rate limits.
 */
const KEY = Symbol.for("podium.serial");
const g = globalThis as unknown as { [KEY]?: Map<string, Promise<unknown>> };
if (!g[KEY]) g[KEY] = new Map();
const queues: Map<string, Promise<unknown>> = g[KEY];

export function serial<T>(key: string, task: () => Promise<T>): Promise<T> {
  const before = queues.get(key) ?? Promise.resolve();
  const mine = before.catch(() => {}).then(task);
  queues.set(key, mine);
  mine
    .catch(() => {})
    .finally(() => {
      if (queues.get(key) === mine) queues.delete(key);
    });
  return mine;
}
