// Vitest config for mission-control.
// Excludes macOS AppleDouble sidecar files (._*.test.ts) — binary junk that
// esbuild cannot parse; the external volume regenerates them on every write.
// Also excludes e2e/ — those are Playwright specs run by `npm run test:e2e`,
// not Vitest unit tests.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    exclude: [
      "**/node_modules/**",
      "**/dist/**",
      "**/._*",
      "**/e2e/**",
    ],
  },
});
