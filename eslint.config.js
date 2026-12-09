// Basic lint setup: ESLint + typescript-eslint recommended rules, with
// eslint-config-prettier last so formatting is left entirely to Prettier.
import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import prettier from "eslint-config-prettier";
import tseslint from "typescript-eslint";

export default defineConfig(
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/coverage/**",
      "ai-logs/**",
      ".vercel/**",
    ],
  },
  js.configs.recommended,
  tseslint.configs.recommended,
  prettier,
);
