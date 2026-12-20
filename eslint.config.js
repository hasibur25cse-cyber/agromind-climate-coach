import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';

/**
 * Minimal flat ESLint config (added 2026-12-21). Deliberately small:
 * recommended JS/TS rules only, no stylistic rules — formatting stays
 * with Prettier and typechecking with tsc. Run: npm run lint:eslint
 */
export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      'docs/**',
      'client/public/**',
      'workflows/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['client/**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser } },
    plugins: { 'react-hooks': reactHooks },
    // Classic hooks rules only; the v6 compiler rules
    // (set-state-in-effect, purity, ...) flag 24 pre-existing
    // patterns and are not adopted in this pass.
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
  {
    files: ['server/**/*.ts', 'shared/**/*.ts'],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    rules: {
      // The codebase intentionally uses `any` at API/mongoose edges;
      // tsc strict mode is the real gate. Keep this as a warning so
      // new code is nudged without failing on the existing count.
      '@typescript-eslint/no-explicit-any': 'warn',
      // Express request augmentation uses `declare global { namespace
      // Express { ... } }` — the standard, only way to type req.user.
      '@typescript-eslint/no-namespace': 'off',
      // Error `cause` options need ES2022 lib types; client targets ES2020.
      'preserve-caught-error': 'off',
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
);
