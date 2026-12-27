// Vitest configuration for Cloudflare Workers integration testing.
// Uses @cloudflare/vitest-plugin to run tests in the Workers runtime,
// giving us access to D1, Durable Objects, R2, and the full Hono API.

import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest({
      // Vitest 4 isolates storage per test file (shared within a file), which
      // replaces the old `isolatedStorage: false` option (removed upstream).
      // DO integration tests scope state by distinct auvIds per test.
      wrangler: {
        configPath: "./wrangler.toml",
        environment: "dev",
      },
      miniflare: {
        d1Databases: ["FLEET_DB"],
        r2Buckets: ["MISSION_STORE"],
        durableObjects: {
          FEDERATION_COORDINATOR: "FederationCoordinator",
        },
      },
    }),
  ],
  test: {
    // Exclude macOS AppleDouble sidecar files (._*.test.ts) — binary junk that
    // esbuild cannot parse. Created automatically on external/APFS volumes.
    exclude: [
      "**/node_modules/**",
      "**/dist/**",
      "**/cypress/**",
      "**/.{idea,git,cache,output,temp}/**",
      "**/{karma,rollup,webpack,vite,vitest,jest,ava,babel,nyc,cypress,tsup,build,eslint,prettier}.config.*",
      "**/._*",
    ],
  },
});
