import { execFileSync } from 'node:child_process';
import { testDatabaseUrl } from './load-env.js';

/**
 * Vitest global setup: apply pending migrations to the test database.
 * Nothing is wiped; every test creates its own tenants with unique slugs and
 * asserts only on those, so leftover rows from earlier runs cannot interfere.
 */
export default function migrateDatabase(): void {
  execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: testDatabaseUrl() },
    stdio: 'pipe',
  });
}
