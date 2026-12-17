const NODE_ENVS = ['development', 'test', 'production'] as const;
const LOG_LEVELS = [
  'fatal',
  'error',
  'warn',
  'info',
  'debug',
  'trace',
  'silent',
] as const;

export type NodeEnv = (typeof NODE_ENVS)[number];
export type LogLevel = (typeof LOG_LEVELS)[number];

export interface Env {
  NODE_ENV: NodeEnv;
  PORT: number;
  LOG_LEVEL: LogLevel;
  DATABASE_URL: string;
}

function oneOf<T extends string>(
  name: string,
  value: unknown,
  allowed: readonly T[],
  fallback: T,
): T {
  if (value === undefined || value === '') {
    return fallback;
  }
  if (
    typeof value === 'string' &&
    (allowed as readonly string[]).includes(value)
  ) {
    return value as T;
  }
  throw new Error(`${name} must be one of: ${allowed.join(', ')}`);
}

function port(value: unknown, fallback: number): number {
  if (value === undefined || value === '') {
    return fallback;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535');
  }
  return parsed;
}

function databaseUrl(value: unknown): string {
  if (typeof value !== 'string' || !/^postgres(ql)?:\/\/.+/.test(value)) {
    throw new Error('DATABASE_URL must be a postgresql:// connection string');
  }
  return value;
}

/**
 * Validates process environment at boot so a misconfigured container fails
 * fast instead of misbehaving at request time. Used by ConfigModule.
 */
export function validateEnv(raw: Record<string, unknown>): Env {
  return {
    NODE_ENV: oneOf('NODE_ENV', raw.NODE_ENV, NODE_ENVS, 'development'),
    PORT: port(raw.PORT, 3000),
    LOG_LEVEL: oneOf('LOG_LEVEL', raw.LOG_LEVEL, LOG_LEVELS, 'info'),
    DATABASE_URL: databaseUrl(raw.DATABASE_URL),
  };
}
