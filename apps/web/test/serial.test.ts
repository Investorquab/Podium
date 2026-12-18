import { describe, expect, it } from "vitest";
import { serial } from "@/lib/serial";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("serial", () => {
  it("runs tasks with the same key one at a time, in order", async () => {
    const log: string[] = [];
    let running = 0;
    let most = 0;
    const task = (name: string, ms: number) => async () => {
      running++;
      most = Math.max(most, running);
      log.push(`start ${name}`);
      await sleep(ms);
      log.push(`end ${name}`);
      running--;
      return name;
    };
    const out = await Promise.all([
      serial("run_a", task("1", 30)),
      serial("run_a", task("2", 5)),
      serial("run_a", task("3", 1)),
    ]);
    expect(out).toEqual(["1", "2", "3"]);
    expect(most).toBe(1);
    expect(log).toEqual(["start 1", "end 1", "start 2", "end 2", "start 3", "end 3"]);
  });

  it("lets different keys run at the same time", async () => {
    let running = 0;
    let most = 0;
    const task = async () => {
      running++;
      most = Math.max(most, running);
      await sleep(10);
      running--;
    };
    await Promise.all([serial("run_a", task), serial("run_b", task)]);
    expect(most).toBe(2);
  });

  it("keeps going after a task fails, and passes the failure to its caller", async () => {
    const failed = serial("run_c", async () => {
      throw new Error("refused");
    });
    const next = serial("run_c", async () => "paid");
    await expect(failed).rejects.toThrow("refused");
    await expect(next).resolves.toBe("paid");
  });
});
