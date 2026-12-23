import { defineConfig } from "vitest/config";

// What must never break: money (the kit's own rules, run on this game's database), sign-in and the security headers.
// Any other test here is deleted when a change breaks it (web/README.md, "The tests"). No real network, no real money.
export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
    testTimeout: 30_000,
    hookTimeout: 60_000,
    pool: "forks",
    maxWorkers: 2,
  },
});
