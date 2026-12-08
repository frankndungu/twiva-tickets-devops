import { defineConfig } from 'vitest/config';
import { ignoreDecoratorMetadataGuards } from './test/support/ignore-decorator-metadata-guards.js';
import { E2E_TEST_DB } from './test/support/test-database.js';

// Testing pyramid, one Vitest project per level:
//   unit         src/**/*.spec.ts              no I/O, mocked collaborators
//   integration  test/integration/*.int-spec.ts  services + a real Postgres test DB
//   e2e          test/**/*.e2e-spec.ts          HTTP through the whole Nest app
// The integration and e2e projects each get their own throwaway database
// (created by their globalSetup, dropped afterwards), never the dev database.
export default defineConfig({
  // Keeps compiler-generated decorator-metadata guards out of branch
  // coverage; see the file for why.
  plugins: [ignoreDecoratorMetadataGuards()],
  // Resolves the path aliases declared in tsconfig.json, including the ones
  // added by `nest g library`. Requires Vite 8, which ships this option.
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    coverage: {
      provider: 'v8',
      reporter: [['text', { skipFull: false }], 'html', 'json-summary'],
      reportsDirectory: './coverage',
      include: ['src/**/*.ts'],
      exclude: [
        'src/**/*.spec.ts',
        // Process bootstrap: only creates the app and calls listen().
        'src/main.ts',
        // TypeORM CLI configuration and schema migrations, not app code.
        // The migration still runs in every integration/e2e run.
        'src/database/**',
      ],
      thresholds: {
        statements: 100,
        branches: 100,
        functions: 100,
        lines: 100,
      },
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['src/**/*.spec.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['test/integration/**/*.int-spec.ts'],
          globalSetup: ['./test/support/global-setup.integration.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'e2e',
          include: ['test/**/*.e2e-spec.ts'],
          globalSetup: ['./test/support/global-setup.e2e.ts'],
          // AppModule reads POSTGRES_DB from the environment before .env.
          env: { POSTGRES_DB: E2E_TEST_DB },
        },
      },
    ],
  },
});
