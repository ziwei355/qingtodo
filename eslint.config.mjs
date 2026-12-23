import js from "@eslint/js";
import globals from "globals";

const commonRules = {
  "no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
  "no-undef": "error",
  eqeqeq: ["error", "always"],
  "prefer-const": "error",
  "no-var": "error",
  semi: ["error", "always"],
  quotes: ["error", "double", { avoidEscape: true }],
  "no-console": "off"
};

export default [
  {
    ignores: ["node_modules/**", "dist/**", "data/**", "coverage/**"]
  },
  js.configs.recommended,
  {
    files: ["src/**/*.mjs", "scripts/**/*.mjs", "tests/**/*.mjs", "eslint.config.mjs"],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: "module",
      globals: { ...globals.node }
    },
    rules: commonRules
  },
  {
    files: ["public/**/*.js"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "script",
      globals: { ...globals.browser }
    },
    rules: commonRules
  }
];
