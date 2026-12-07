import js from "@eslint/js";
import globals from "globals";

export default [
  { ignores: ["node_modules/", "etf/data/"] },
  js.configs.recommended,
  {
    files: ["**/*.js"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "script",
      globals: globals.browser,
    },
  },
  {
    files: ["countries/**/*.js"],
    languageOptions: {
      globals: { d3: "readonly", topojson: "readonly" },
    },
  },
];
