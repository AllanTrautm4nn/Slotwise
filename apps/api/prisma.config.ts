import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'prisma/config';

// The Prisma CLI does not read .env files; reuse the repository-level one when it exists.
const rootEnv = resolve(import.meta.dirname, '../../.env');
if (existsSync(rootEnv)) {
  process.loadEnvFile(rootEnv);
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  // Optional here so `prisma generate` works without a database (Docker build, CI);
  // commands that need a connection fail with a clear error when it is missing.
  datasource: {
    url: process.env.DATABASE_URL,
  },
});
