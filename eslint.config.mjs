import js from '@eslint/js';
import stylistic from '@stylistic/eslint-plugin';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

function isDefinitelyArray(type, checker) {
    if (checker.isArrayType(type) || checker.isTupleType(type)) {
        return true;
    }
    if (type.isUnion()) {
        return type.types.every(member => isDefinitelyArray(member, checker));
    }
    if (type.isIntersection()) {
        return type.types.some(member => isDefinitelyArray(member, checker));
    }

    const constraint = checker.getBaseConstraintOfType(type);
    if (constraint && constraint !== type) {
        return isDefinitelyArray(constraint, checker);
    }
    return type.getBaseTypes()?.some(base => isDefinitelyArray(base, checker)) === true;
}

function unwrapTypeOnlyExpression(expression) {
    while (
        expression.type === 'TSAsExpression'
        || expression.type === 'TSTypeAssertion'
        || expression.type === 'TSNonNullExpression'
        || expression.type === 'TSSatisfiesExpression'
    ) {
        expression = expression.expression;
    }
    return expression;
}

const compatibility = {
    rules: {
        // WeChat's loose Babel transform can compile array spread to concat.
        'array-spread-requires-array': {
            meta: {
                type: 'problem',
                schema: [],
                messages: {
                    requireArray: '数组展开要求可确认的数组类型。请先收窄类型，或对可迭代值使用 Array.from()。',
                },
            },
            create(context) {
                const services = context.sourceCode.parserServices;
                const checker = services.program.getTypeChecker();

                return {
                    'ArrayExpression > SpreadElement'(node) {
                        if (!isDefinitelyArray(services.getTypeAtLocation(node.argument), checker)) {
                            context.report({ node, messageId: 'requireArray' });
                        }
                    },
                };
            },
        },
        // The release minifier has miscompiled boolean defaults in nullish coalescing expressions.
        'no-boolean-nullish-default': {
            meta: {
                type: 'problem',
                schema: [],
                messages: {
                    booleanDefault: '请使用显式布尔判断或条件表达式，避免把布尔字面量用作 ?? 的默认值。',
                },
            },
            create(context) {
                return {
                    'LogicalExpression[operator="??"]'(node) {
                        const fallback = unwrapTypeOnlyExpression(node.right);
                        if (fallback.type === 'Literal' && typeof fallback.value === 'boolean') {
                            context.report({ node: fallback, messageId: 'booleanDefault' });
                        }
                    },
                };
            },
        },
    },
};

export default defineConfig(
    globalIgnores([
        '**/*',
        '!assets/',
        '!assets/**/*/',
        '!assets/**/*.ts',
        'assets/third/',
        '**/node_modules/',
        '**/.git/',
    ]),
    {
        files: ['assets/**/*.ts'],
        extends: [js.configs.recommended],
        languageOptions: {
            parser: tseslint.parser,
            parserOptions: {
                project: './tsconfig.eslint.json',
                tsconfigRootDir: import.meta.dirname,
            },
        },
        plugins: { '@stylistic': stylistic, zwgame: compatibility },
        rules: {
            curly: ['error', 'all'],
            'zwgame/array-spread-requires-array': 'error',
            'zwgame/no-boolean-nullish-default': 'error',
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
