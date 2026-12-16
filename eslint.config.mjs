import { FlatCompat } from '@eslint/eslintrc';

const compat = new FlatCompat({ baseDirectory: import.meta.dirname ?? process.cwd() });

const config = [
  { ignores: ['.worktrees/**', '.next/**', '.next-*/**', '.e2e/**', 'node_modules/**', 'reference/**', 'supabase/functions/**', 'ios/**', 'worker/**', '**/*.generated.ts', 'data/**', 'private/**', 'test-results/**', 'playwright-report/**', 'next-env.d.ts'] },
  ...compat.extends('next/core-web-vitals', 'next/typescript'),
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      // Photos and product pictures are private local files, so the Next image optimiser is not used.
      '@next/next/no-img-element': 'off',
    },
  },
  {
    files: ['src/engine/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: ['@/server/*', '@/app/*', '@/components/*', 'node:*'] }],
    },
  },
];

export default config;
