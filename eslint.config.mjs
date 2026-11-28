import js from '@eslint/js';
import stylistic from '@stylistic/eslint-plugin';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig(
    globalIgnores([
        '**/*',
        '!assets/',
        '!assets/**/*/',
        '!assets/**/*.{ts,js}',
        'assets/third/',
        '**/node_modules/',
        '**/.git/',
    ]),
    {
        files: ['assets/**/*.{ts,js}'],
        extends: [js.configs.recommended],
        plugins: { '@stylistic': stylistic },
        rules: {
            curly: ['error', 'all'],
            '@stylistic/brace-style': ['error', '1tbs', { allowSingleLine: true }],
            '@stylistic/comma-dangle': ['error', 'always-multiline'],
            '@stylistic/comma-spacing': 'error',
            '@stylistic/eol-last': ['error', 'always'],
            '@stylistic/indent': ['error', 4, { SwitchCase: 1 }],
            '@stylistic/key-spacing': 'error',
            '@stylistic/keyword-spacing': 'error',
            '@stylistic/linebreak-style': ['error', 'unix'],
            '@stylistic/list-style': ['error', {
                overrides: { '()': 'off', '[]': 'off', '<>': 'off' },
            }],
            '@stylistic/no-multiple-empty-lines': ['error', { max: 1, maxBOF: 0, maxEOF: 0 }],
            '@stylistic/no-trailing-spaces': 'error',
            '@stylistic/quotes': ['error', 'single', { avoidEscape: true }],
            '@stylistic/semi': ['error', 'always'],
            '@stylistic/space-before-blocks': 'error',
            '@stylistic/space-infix-ops': 'error',
        },
    },
    {
        files: ['assets/**/*.ts'],
        extends: [tseslint.configs.recommended],
        rules: {
            '@stylistic/type-annotation-spacing': 'error',
        },
    },
);
