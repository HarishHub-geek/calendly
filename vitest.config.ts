import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // The on-disk transform cache goes stale between edits and makes every test file fail with
    // "failed to find the current suite". The suite runs in about a second, so skip the cache.
    fsModuleCache: false,
  },
});
