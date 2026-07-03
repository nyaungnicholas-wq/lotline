import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

/**
 * Minimal, offline, pure-function smoke-test config. No jsdom, no network —
 * these tests exercise deterministic analysis/formatting helpers only.
 *
 * The `@/*` alias mirrors tsconfig.json so tests import the same way source does.
 */
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    globals: false,
  },
});
