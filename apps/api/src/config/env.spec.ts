import { validateEnv } from './env.js';

describe('validateEnv', () => {
  it('applies defaults when variables are missing', () => {
    expect(validateEnv({})).toEqual({
      NODE_ENV: 'development',
      PORT: 3000,
      LOG_LEVEL: 'info',
    });
  });

  it('parses valid values', () => {
    expect(
      validateEnv({ NODE_ENV: 'production', PORT: '8080', LOG_LEVEL: 'warn' }),
    ).toEqual({ NODE_ENV: 'production', PORT: 8080, LOG_LEVEL: 'warn' });
  });

  it.each(['abc', '0', '70000', '3000.5'])(
    'rejects invalid PORT %s',
    (value) => {
      expect(() => validateEnv({ PORT: value })).toThrow(/PORT/);
    },
  );

  it('rejects unknown NODE_ENV', () => {
    expect(() => validateEnv({ NODE_ENV: 'staging' })).toThrow(/NODE_ENV/);
  });

  it('rejects unknown LOG_LEVEL', () => {
    expect(() => validateEnv({ LOG_LEVEL: 'verbose' })).toThrow(/LOG_LEVEL/);
  });
});
