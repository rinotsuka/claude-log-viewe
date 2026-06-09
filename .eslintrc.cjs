/* eslint-env node */
module.exports = {
  root: true,
  parser: '@typescript-eslint/parser',
  parserOptions: {
    ecmaVersion: 2022,
    sourceType: 'module',
    ecmaFeatures: { jsx: true },
  },
  env: { node: true, browser: true, es2022: true },
  plugins: ['@typescript-eslint', 'react', 'react-hooks'],
  extends: [
    'eslint:recommended',
    'plugin:@typescript-eslint/recommended',
    'plugin:react/recommended',
    'plugin:react-hooks/recommended',
  ],
  settings: { react: { version: 'detect' } },
  ignorePatterns: [
    'out/',
    'dist/',
    'release/',
    'node_modules/',
    '*.config.ts',
    '*.config.cjs',
    '.eslintrc.cjs',
  ],
  rules: {
    'react/react-in-jsx-scope': 'off',
    'react/prop-types': 'off',
    '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
    '@typescript-eslint/consistent-type-imports': 'warn',
  },
  overrides: [
    {
      // Renderer security invariant (ADR 0001): src/** must never reach the
      // filesystem or the main process directly — everything goes through
      // window.api (src/ipc/client.ts).
      files: ['src/**/*.{ts,tsx}'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            paths: [
              { name: 'fs', message: 'Renderer must not import fs (ADR 0001). Use window.api via src/ipc/client.ts.' },
              { name: 'node:fs', message: 'Renderer must not import node:fs (ADR 0001).' },
              { name: 'fs/promises', message: 'Renderer must not import fs/promises (ADR 0001).' },
              { name: 'node:fs/promises', message: 'Renderer must not import node:fs/promises (ADR 0001).' },
              { name: 'path', message: 'Renderer must not import path (ADR 0001); paths from main are display-only strings.' },
              { name: 'electron', message: 'Renderer must not import electron directly (ADR 0001); use window.api.' },
              { name: 'chokidar', message: 'Renderer must not watch the filesystem (ADR 0001).' },
              { name: 'electron-store', message: 'Renderer must not touch settings storage (ADR 0001); use window.api settings.' },
            ],
            patterns: [
              {
                group: ['**/electron/**'],
                message: 'Renderer must not import main-process modules (ADR 0001).',
              },
            ],
          },
        ],
      },
    },
  ],
};
