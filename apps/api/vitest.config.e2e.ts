import { defineConfig } from 'vitest/config';
import { testDatabaseUrl } from './test/support/load-env.js';

// E2E and integration tests run against a real PostgreSQL (see DATABASE_URL_TEST).
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    globalSetup: ['./test/support/migrate-database.ts'],
    env: {
      DATABASE_URL: testDatabaseUrl(),
      // Keep request logs out of the test report; log behaviour is not under test here.
      LOG_LEVEL: 'silent',
    },
  },
});
