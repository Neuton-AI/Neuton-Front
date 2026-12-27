import js from '@eslint/js'
import comments from '@eslint-community/eslint-plugin-eslint-comments'
import { defineConfig, globalIgnores } from 'eslint/config'
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript'
import importX, { createNodeResolver } from 'eslint-plugin-import-x'
import security from 'eslint-plugin-security'
import sonarjs from 'eslint-plugin-sonarjs'
import globals from 'globals'
import tseslint from 'typescript-eslint'
import currentLint from './eslint.config.js'

const javascript = '**/*.{js,jsx,mjs,cjs}'
const typescript = '**/*.{ts,tsx,mts,cts}'
const explicitTypePredicate = {
  selector: 'TSTypePredicate[asserts=false]',
  message: 'Use inferred type narrowing instead of an explicit type predicate.',
}
export default defineConfig(
  ...currentLint,
  globalIgnores([
    '**/dist/',
    '**/build/',
    '**/.next/',
    '**/.venv/',
    '**/coverage/',
    '**/.vite/',
    '**/.vite-temp/',
    '**/.agents/',
    'Temp/',
  ]),
  { linterOptions: { noInlineConfig: true } },
  {
    files: [javascript],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    languageOptions: {
      globals: globals.node,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    rules: { 'no-empty-function': 'error' },
  },
  {
    files: ['src/**/*.{js,jsx,mjs,cjs}'],
    languageOptions: { globals: globals.browser },
  },
  {
    files: [typescript],
    extends: [tseslint.configs.strictTypeChecked],
    languageOptions: {
      parserOptions: {
        project: './tsconfig.app.json',
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/consistent-type-assertions': [
        'error',
        { assertionStyle: 'never' },
      ],
      '@typescript-eslint/no-empty-function': 'error',
      '@typescript-eslint/no-floating-promises': [
        'error',
        { ignoreVoid: false },
      ],
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/restrict-template-expressions': [
        'error',
        {
          allowAny: false,
          allowArray: false,
          allowBoolean: false,
          allowNever: false,
          allowNullish: false,
          allowNumber: true,
          allowRegExp: false,
        },
      ],
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      'no-restricted-syntax': ['error', explicitTypePredicate],
    },
  },
  {
    files: ['functions/**/*.{ts,tsx,mts,cts}'],
    languageOptions: {
      parserOptions: { project: './tsconfig.functions.json' },
    },
  },
  {
    files: ['vite.config.ts', 'vitest.config.ts'],
    languageOptions: {
      parserOptions: { project: './tsconfig.node.json' },
    },
  },
  {
    files: [
      'src/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}',
      'functions/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}',
      'scripts/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}',
    ],
    ignores: [
      '**/*.{test,spec}.{ts,tsx,mts,cts,js,jsx,mjs,cjs}',
      'src/test/**',
    ],
    rules: {
      'no-restricted-syntax': [
        'error',
        explicitTypePredicate,
        {
          selector: 'Program[comments.length>0]',
          message: 'Comments are forbidden in production source and scripts.',
        },
      ],
    },
  },
  {
    files: [typescript, javascript],
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    plugins: {
      '@eslint-community/eslint-comments': comments,
      'import-x': importX,
      security,
      sonarjs,
    },
    settings: {
      'import-x/parsers-next': [
        { parser: tseslint.parser, extensions: ['.ts', '.tsx'] },
      ],
      'import-x/resolver-next': [
        createTypeScriptImportResolver({
          project: './tsconfig.json',
        }),
        createNodeResolver({
          extensions: ['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.json'],
          extensionAlias: {
            '.js': ['.js', '.ts', '.tsx'],
            '.jsx': ['.jsx', '.tsx'],
          },
        }),
      ],
    },
    rules: {
      '@typescript-eslint/ban-ts-comment': [
        'error',
        {
          'ts-check': true,
          'ts-expect-error': true,
          'ts-ignore': true,
          'ts-nocheck': true,
        },
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-explicit-any': 'error',
      '@eslint-community/eslint-comments/require-description': 'error',
      '@eslint-community/eslint-comments/no-unlimited-disable': 'error',
      'import-x/no-cycle': ['error', { ignoreExternal: true }],
      'import-x/no-duplicates': 'error',
      'security/detect-eval-with-expression': 'error',
      'security/detect-unsafe-regex': 'error',
      'sonarjs/cognitive-complexity': ['warn', 22],
    },
  },
  {
    files: ['**/*.tsx'],
    rules: { 'sonarjs/cognitive-complexity': 'off' },
  },
)
