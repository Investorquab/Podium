import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    exclude: process.env.PODIUM_LIVE ? [] : ["test/**/*.live.test.ts"],
    testTimeout: process.env.PODIUM_LIVE ? 180_000 : 5_000,
  },
});
