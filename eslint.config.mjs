import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "dist/**",
    ".wrangler/**",
    ".vinext/**",
    "cloudflare-env.d.ts",
    "next-env.d.ts",
    // Generated from maplibre-gl before dev/build. Third-party bundle.
    "public/vendor/**",
  ]),
]);

export default eslintConfig;
