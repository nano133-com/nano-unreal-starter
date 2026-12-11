import { defineConfig } from "vitest/config";

// The tests cover what must never break: money (the kit's own rules, run on this game's database), sign-in, the headers
// that the Unreal Engine page needs, and the line of state that the page sends to the game. No real network and no real money.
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
