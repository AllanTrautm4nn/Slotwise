import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    // Keep request logs out of the test report; log behaviour is not under test here.
    env: { LOG_LEVEL: 'silent' },
  },
});
