import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const DEFAULT_TEST_DATABASE_URL =
  'postgresql://slotwise:slotwise_local_only@localhost:5432/slotwise_test';

/**
 * Returns the database URL for DB-backed tests. Reads the repository .env when
 * present so local runs need no extra setup; CI sets DATABASE_URL_TEST directly.
 */
export function testDatabaseUrl(): string {
  const rootEnv = resolve(import.meta.dirname, '../../../../.env');
  if (existsSync(rootEnv)) {
    process.loadEnvFile(rootEnv);
  }
  return process.env.DATABASE_URL_TEST ?? DEFAULT_TEST_DATABASE_URL;
}
