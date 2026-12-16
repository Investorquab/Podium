import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(new URL("./test/empty.ts", import.meta.url)),
    },
  },
  test: {
    include: ["test/**/*.test.ts"],
    exclude: process.env.PODIUM_LIVE ? [] : ["test/**/*.live.test.ts"],
    testTimeout: process.env.PODIUM_LIVE ? 240_000 : 20_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
});
