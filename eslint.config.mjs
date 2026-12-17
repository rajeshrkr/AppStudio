// Rule 09 (OD-07, approved 2026-10-23): one ESLint 9 flat config for backend, generator and Studio.
// Formatting is Prettier's job (eslint-config-prettier turns off conflicting style rules).
import js from '@eslint/js';
import globals from 'globals';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import prettier from 'eslint-config-prettier';

const shared = {
  'no-unused-vars': ['error', { args: 'none', ignoreRestSiblings: true, caughtErrors: 'none' }],
  'no-console': 'off',
  eqeqeq: ['error', 'always', { null: 'ignore' }],
  'prefer-const': 'error',
  'no-var': 'error',
};

const reactRules = {
  ...react.configs.recommended.rules,
  ...react.configs['jsx-runtime'].rules,
  'react/prop-types': 'off', // plain JavaScript project; props are documented in JSDoc
  'react-hooks/rules-of-hooks': 'error',
  'react-hooks/exhaustive-deps': 'warn',
};

export default [
  { ignores: ['**/node_modules/**', '**/dist/**', '**/coverage/**', 'generated-artifacts/**'] },
  js.configs.recommended,

  // Node.js (CommonJS): backend, generator engine, samples
  {
    files: ['backend/**/*.js', 'scripts/**/*.js', 'test-projects/**/*.js', 'generator/src/**/*.js', 'generator/bin/**/*.js', 'generator/tests/**/*.js', 'samples/**/*.js'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'commonjs', globals: { ...globals.node } },
    rules: shared,
  },
  { files: ['backend/tests/**/*.js', 'generator/tests/**/*.js'], languageOptions: { globals: { ...globals.jest } } },
  // Custom JavaScript sandbox: a Web Worker script served to the browser preview
  { files: ['backend/src/features/preview/sandbox/*.js'], languageOptions: { sourceType: 'script', globals: { ...globals.worker } } },

  // React Native source shared by generated apps and the Studio canvas
  {
    files: ['generator/app-template/**/*.{js,jsx}'],
    plugins: { react, 'react-hooks': reactHooks },
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { ...globals.browser, __DEV__: 'readonly', process: 'readonly' },
    },
    settings: { react: { version: '19.3' } },
    rules: { ...shared, ...reactRules },
  },

  // Studio (React web)
  {
    files: ['studio/src/**/*.{js,jsx}'],
    plugins: { react, 'react-hooks': reactHooks },
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { ...globals.browser },
    },
    settings: { react: { version: '18.3' } },
    rules: { ...shared, ...reactRules },
  },
  { files: ['studio/src/**/*.test.js'], languageOptions: { globals: { ...globals.node } } },
  { files: ['studio/*.config.js', 'eslint.config.mjs'], languageOptions: { sourceType: 'module', globals: { ...globals.node } } },

  prettier,
];
