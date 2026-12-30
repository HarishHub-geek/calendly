import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Every test file has intermittently failed with "failed to find the current suite" on Windows,
    // usually on the first run after editing files; a rerun passes. Deleting the on-disk transform cache
    // cleared it at least once, so the cache is off. The suite runs in about a second, so nothing is lost.
    // If it still happens, rerun; see docs/automated-tests.md.
    fsModuleCache: false,
  },
});
