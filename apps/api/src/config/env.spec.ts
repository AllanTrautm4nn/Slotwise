import { validateEnv } from './env.js';

const DATABASE_URL = 'postgresql://user:pass@localhost:5432/db';

describe('validateEnv', () => {
  it('applies defaults when optional variables are missing', () => {
    expect(validateEnv({ DATABASE_URL })).toEqual({
      NODE_ENV: 'development',
      PORT: 3000,
      LOG_LEVEL: 'info',
      DATABASE_URL,
    });
  });

  it('parses valid values', () => {
    expect(
      validateEnv({
        NODE_ENV: 'production',
        PORT: '8080',
        LOG_LEVEL: 'warn',
        DATABASE_URL,
      }),
    ).toEqual({
      NODE_ENV: 'production',
      PORT: 8080,
      LOG_LEVEL: 'warn',
      DATABASE_URL,
    });
  });

  it.each(['abc', '0', '70000', '3000.5'])(
    'rejects invalid PORT %s',
    (value) => {
      expect(() => validateEnv({ DATABASE_URL, PORT: value })).toThrow(/PORT/);
    },
  );

  it('rejects unknown NODE_ENV', () => {
    expect(() => validateEnv({ DATABASE_URL, NODE_ENV: 'staging' })).toThrow(
      /NODE_ENV/,
    );
  });

  it('rejects unknown LOG_LEVEL', () => {
    expect(() => validateEnv({ DATABASE_URL, LOG_LEVEL: 'verbose' })).toThrow(
      /LOG_LEVEL/,
    );
  });

  it.each([undefined, '', 'mysql://localhost/db'])(
    'rejects missing or non-postgres DATABASE_URL %s',
    (value) => {
      expect(() => validateEnv({ DATABASE_URL: value })).toThrow(
        /DATABASE_URL/,
      );
    },
  );
});
