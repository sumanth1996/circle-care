import { configDefaults, defineConfig, mergeConfig } from "vitest/config";
import viteConfig from "./vite.config";

/**
 * CI quality gates (Dec 7, 2026): the coverage floor for unit and API tests. Coverage is measured only when the run
 * asks for it (`npm run test:coverage`), so `npm test` stays as fast as before. The floor sits about 2 points under
 * what main measured on Dec 7 (statements 54.3%, branches 49.1%, functions 42.9%, lines 57.3%), so a change that
 * drops coverage noticeably fails the gate. Screens are mostly covered by the browser suites, which this doesn't count.
 * Raise the numbers as coverage grows; never lower them to get a change through.
 */
export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      // The iPhone app's tests need its own packages and tools: "npm test" in mobile/ runs them (Sprint 72).
      exclude: [...configDefaults.exclude, "mobile/**"],
      coverage: {
        provider: "v8",
        include: ["src/**/*.{ts,tsx}", "server/**/*.{ts,tsx}"],
        exclude: ["**/__tests__/**", "**/*.d.ts"],
        reporter: ["text-summary", "json-summary"],
        reportsDirectory: "coverage",
        thresholds: { statements: 52, branches: 47, functions: 41, lines: 55 },
      },
    },
  }),
);
