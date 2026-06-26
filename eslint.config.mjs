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
    "next-env.d.ts",
    // Coverage report files são gerados pelo v8 (com diretivas
    // /* eslint-disable */ que o ESLint flagra como "unused directive").
    "coverage/**",
    "scripts/**",
  ]),
  // Honra a convenção do projeto: vars/args prefixados com `_` são omissões
  // deliberadas, e `ignoreRestSiblings` cobre o padrão de descartar chaves via
  // rest (ex.: `const { confirmPassword: _cp, ...input } = data`).
  {
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "warn",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
          ignoreRestSiblings: true,
        },
      ],
    },
  },
]);

export default eslintConfig;
