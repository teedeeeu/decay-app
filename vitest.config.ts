import { defineConfig } from "vitest/config";

// Server tests need a Postgres database: DATABASE_URL=postgres://… npm test
export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    fileParallelism: false,
    env: { ENCRYPTION_KEY: "test-encryption-key-that-is-long-enough-123", SHOPIFY_API_SECRET: "test-secret" },
  },
});
