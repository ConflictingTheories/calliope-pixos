import path from 'path';
import js from '@eslint/js';
import react from 'eslint-plugin-react';

/**
 * Local ESLint plugin enforcing Calliope / PixoSpritz file naming conventions.
 * See docs/CONVENTIONS.md for the full specification.
 */
const pixosConventionsPlugin = {
  rules: {
    'no-generic-manager-filename': {
      meta: {
        type: 'problem',
        docs: {
          description:
            'Disallow generic manager.js filenames in favor of explicit <Domain>Manager.js.',
        },
        schema: [],
      },
      create(context) {
        const filename = context.filename || context.getFilename();
        const normalized = filename.replace(/\\/g, '/');
        if (!/\/packages\/[^/]+\/src\//.test(normalized)) return {};
        const base = path.basename(normalized);
        if (/^manager\.(js|jsx)$/i.test(base)) {
          return {
            Program(node) {
              context.report({
                node,
                message:
                  'Avoid generic "{{base}}" filenames; use an explicit PascalCase <Domain>Manager.js name (see docs/CONVENTIONS.md).',
                data: { base },
              });
            },
          };
        }
        return {};
      },
    },
    'consistent-filename': {
      meta: {
        type: 'problem',
        docs: {
          description:
            'Enforce camelCase/PascalCase source filenames (no kebab-case), PascalCase.jsx for React components, and PascalCase.js for core engine class modules.',
        },
        schema: [],
      },
      create(context) {
        const filename = context.filename || context.getFilename();
        const normalized = filename.replace(/\\/g, '/');
        if (!/\/packages\/[^/]+\/src\//.test(normalized)) return {};
        if (/\/__tests__\/|\.(test|spec)\.(js|jsx)$/.test(normalized)) return {};

        const base = path.basename(normalized);
        const ext = path.extname(base);
        const stem = base.slice(0, -ext.length);

        return {
          Program(node) {
            if (stem.includes('-')) {
              context.report({
                node,
                message:
                  'Source module "{{base}}" uses kebab-case; use PascalCase for class/component modules or camelCase for utility/service modules (see docs/CONVENTIONS.md).',
                data: { base },
              });
              return;
            }

            if (
              ext === '.jsx' &&
              stem !== 'index' &&
              stem !== 'app' &&
              stem !== 'main' &&
              !/^use[A-Z]/.test(stem)
            ) {
              const defaultDecl = node.body.find(
                stmt => stmt.type === 'ExportDefaultDeclaration'
              )?.declaration;
              const defaultName =
                defaultDecl?.id?.name ||
                (defaultDecl?.type === 'Identifier' ? defaultDecl.name : null);
              const isComponentDefault =
                Boolean(defaultDecl) && (!defaultName || /^[A-Z]/.test(defaultName));
              if (isComponentDefault && !/^[A-Z][A-Za-z0-9]*$/.test(stem)) {
                context.report({
                  node,
                  message:
                    'React component file "{{base}}" must use PascalCase (or use*.jsx for hooks; see docs/CONVENTIONS.md).',
                  data: { base },
                });
                return;
              }
            }

            if (
              ext === '.js' &&
              stem !== 'index' &&
              /\/packages\/core-js\/src\/engine\/core\//.test(normalized)
            ) {
              const hasDefaultClassExport = node.body.some(
                stmt =>
                  stmt.type === 'ExportDefaultDeclaration' &&
                  stmt.declaration &&
                  (stmt.declaration.type === 'ClassDeclaration' ||
                    stmt.declaration.type === 'ClassExpression')
              );
              if (hasDefaultClassExport && !/^[A-Z][A-Za-z0-9]*$/.test(stem)) {
                context.report({
                  node,
                  message:
                    'Core engine class module "{{base}}" must use PascalCase matching its exported class (see docs/CONVENTIONS.md).',
                  data: { base },
                });
              }
            }
          },
        };
      },
    },
  },
};

export default [
  {
    ignores: [
      'node_modules/**',
      '**/dist/**',
      '**/dist-player/**',
      '**/dist-studio/**',
      '**/player-runtime/**',
      '**/build/**',
      '**/coverage/**',
      '**/.next/**',
      '**/vite-env.d.ts',
      '**/*.config.js',
      'html/**',
      'output/**',
      '**/*.min.js',
      '**/*.min.css',
      '**/*.json',
      '**/*.md',
      'packages/specs/conformance/**',
      'packages/specs/formats/**',
      'packages/specs/generate-c-headers.cjs',
      // TypeScript sources (e.g., packages/script) are type-checked via `tsc --noEmit`
      // (`npm run typecheck`) rather than ESLint because @typescript-eslint is not installed.
      '**/*.ts',
      '**/*.tsx',
      '**/*.skip',
      'tmp_*',
      '**/tmp_*',
    ],
  },
  js.configs.recommended,
  {
    files: ['**/*.{js,jsx}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: {
        ecmaFeatures: {
          jsx: true,
        },
      },
      globals: {
        // Node
        process: 'readonly',
        Buffer: 'readonly',
        global: 'readonly',
        __dirname: 'readonly',
        __filename: 'readonly',
        // Browser APIs
        window: 'readonly',
        document: 'readonly',
        navigator: 'readonly',
        console: 'readonly',
        fetch: 'readonly',
        Request: 'readonly',
        Response: 'readonly',
        Headers: 'readonly',
        AbortController: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        requestAnimationFrame: 'readonly',
        cancelAnimationFrame: 'readonly',
        URLSearchParams: 'readonly',
        URL: 'readonly',
        customElements: 'readonly',
        MutationObserver: 'readonly',
        ResizeObserver: 'readonly',
        Intl: 'readonly',
        alert: 'readonly',
        localStorage: 'readonly',
        sessionStorage: 'readonly',
        location: 'readonly',
        history: 'readonly',
        Event: 'readonly',
        SVGElement: 'readonly',
        Element: 'readonly',
        HTMLElement: 'readonly',
        HTMLCanvasElement: 'readonly',
        CanvasRenderingContext2D: 'readonly',
        Blob: 'readonly',
        FormData: 'readonly',
        module: 'readonly',
        // Browser APIs
        PointerEvent: 'readonly',
        Image: 'readonly',
        Audio: 'readonly',
        AudioContext: 'readonly',
        getComputedStyle: 'readonly',
        performance: 'readonly',
        CustomEvent: 'readonly',
        FontFace: 'readonly',
        SpeechSynthesisUtterance: 'readonly',
        WebSocket: 'readonly',
        TextEncoder: 'readonly',
        TextDecoder: 'readonly',
        crypto: 'readonly',
        btoa: 'readonly',
        atob: 'readonly',
        TransformStream: 'readonly',
        HTMLImageElement: 'readonly',
        self: 'readonly',
        MediaStream: 'readonly',
        MediaRecorder: 'readonly',
        prompt: 'readonly',
        confirm: 'readonly',
        MouseEvent: 'readonly',
        FileReader: 'readonly',
        ImageData: 'readonly',
        WebAssembly: 'readonly',
        Worker: 'readonly',
        File: 'readonly',
        indexedDB: 'readonly',
        HTMLInputElement: 'readonly',
        HTMLTextAreaElement: 'readonly',
        Node: 'readonly',
        CSS: 'readonly',
        structuredClone: 'readonly',
      },
    },
    rules: {
      // Errors - actual logical issues
      'no-undef': 'error',
      'no-const-assign': 'error',
      'no-delete-var': 'error',
      'no-dupe-args': 'error',
      'no-dupe-keys': 'error',
      'no-duplicate-case': 'error',
      'no-func-assign': 'error',
      'no-import-assign': 'error',
      'no-setter-return': 'error',
      'no-this-before-super': 'error',
      'no-unreachable': 'error',
      'no-unsafe-negation': 'error',
      'valid-typeof': 'error',
      'constructor-super': 'error',
      'for-direction': 'error',

      // Warnings - code quality, not blockers
      'no-var': 'warn',
      'no-unused-vars': [
        'warn',
        {
          args: 'none',
          argsIgnorePattern: '^_',
          caughtErrors: 'none',
        },
      ],
      'no-console': ['warn', { allow: ['warn', 'error', 'info'] }],
      'no-debugger': 'warn',
      'no-empty': 'warn',
      'no-extra-boolean-cast': 'warn',
      'no-fallthrough': 'warn',
      'no-irregular-whitespace': 'warn',
      'no-loss-of-precision': 'warn',
      'no-octal': 'warn',
      'no-redeclare': 'warn',
      'no-sparse-arrays': 'warn',
      'no-case-declarations': 'warn',
      'no-async-promise-executor': 'warn',
      'no-useless-escape': 'warn',
      'no-prototype-builtins': 'warn',
      'no-constant-binary-expression': 'warn',
      'no-dupe-class-members': 'warn',
      'use-isnan': 'warn',

      // Style - disabled, let prettier handle it
      indent: 'off',
      'no-tabs': 'off',
      'no-mixed-spaces-and-tabs': 'off',
      semi: 'off',
      quotes: 'off',
      'comma-dangle': 'off',
      'no-trailing-spaces': 'off',
      'eol-last': 'off',
      'keyword-spacing': 'off',
      'space-before-blocks': 'off',
      'object-curly-spacing': 'off',
      'array-bracket-spacing': 'off',
      'computed-property-spacing': 'off',
      'key-spacing': 'off',
      'no-multi-spaces': 'off',

      // Best practices - warnings only
      eqeqeq: ['warn', 'smart'],
      'no-eval': 'warn',
      'no-implied-eval': 'warn',
      'no-extend-native': 'warn',
      'no-multi-assign': 'warn',
      'no-with': 'warn',
    },
  },
  {
    files: ['**/*.jsx'],
    plugins: {
      react,
    },
    settings: {
      react: {
        version: 'detect',
      },
    },
    rules: {
      'react/jsx-uses-vars': 'error',
      'react/jsx-uses-react': 'off',
      'react/react-in-jsx-scope': 'off',
      'react/prop-types': 'off',
      'react/display-name': 'warn',
    },
  },
  {
    // Node scripts: add process/console globals without forcing CommonJS parsing (.mjs stay ESM).
    files: ['**/*.mjs', 'scripts/**/*.js'],
    languageOptions: {
      globals: {
        process: 'readonly',
        Buffer: 'readonly',
        console: 'readonly',
        __dirname: 'readonly',
        __filename: 'readonly',
        global: 'readonly',
      },
    },
  },
  {
    // CommonJS entry (.cjs, e.g. Electron main process).
    files: ['**/*.cjs'],
    languageOptions: {
      sourceType: 'commonjs',
      globals: {
        process: 'readonly',
        Buffer: 'readonly',
        console: 'readonly',
        __dirname: 'readonly',
        __filename: 'readonly',
        require: 'readonly',
        module: 'readonly',
        exports: 'readonly',
        global: 'readonly',
      },
    },
  },
  {
    files: ['packages/editor/src/**/*.{js,jsx}'],
    rules: {
      'no-restricted-globals': [
        'error',
        { name: 'confirm', message: 'Use useConfirm() instead of native confirm().' },
        { name: 'alert', message: 'Use useToast() instead of native alert().' },
        { name: 'prompt', message: 'Use a Modal input instead of native prompt().' },
      ],
    },
  },
  {
    files: ['packages/*/src/**/*.{js,jsx}'],
    plugins: {
      'pixos-conventions': pixosConventionsPlugin,
    },
    rules: {
      'pixos-conventions/no-generic-manager-filename': 'error',
      'pixos-conventions/consistent-filename': 'error',
    },
  },
  {
    // packages/specs/src preserves established kebab-case public subpath exports
    files: ['packages/specs/src/**/*.{js,mjs}'],
    rules: {
      'pixos-conventions/consistent-filename': 'off',
    },
  },
  {
    files: ['**/__tests__/**', '**/*.test.*', '**/*.spec.*', '**/vitest.setup.js'],
    languageOptions: {
      globals: {
        describe: 'readonly',
        test: 'readonly',
        expect: 'readonly',
        jest: 'readonly',
        it: 'readonly',
        beforeEach: 'readonly',
        afterEach: 'readonly',
        beforeAll: 'readonly',
        afterAll: 'readonly',
        vi: 'readonly',
      },
    },
    rules: {
      'no-undef': 'warn',
    },
  },
];
