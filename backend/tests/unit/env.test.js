import { describe, expect, it } from 'vitest';
import { parseEnv } from '../../src/config/env.js';

const VALID_ACCESS = 'a'.repeat(32);
const VALID_REFRESH = 'b'.repeat(32);

describe('Environment validation (parseEnv)', () => {
  it('parses a valid development configuration with safe defaults', () => {
    const env = parseEnv({
      NODE_ENV: 'development',
      PORT: '5050',
      MONGODB_URI: 'mongodb://127.0.0.1:27017/issueflow',
      FRONTEND_URL: 'http://localhost:5173/',
      JWT_ACCESS_SECRET: VALID_ACCESS,
      JWT_REFRESH_SECRET: VALID_REFRESH,
    });

    expect(env.nodeEnv).toBe('development');
    expect(env.isDevelopment).toBe(true);
    expect(env.isProduction).toBe(false);
    expect(env.port).toBe(5050);
    expect(env.frontendUrl).toBe('http://localhost:5173');
    expect(env.cookie.secure).toBe(false);
    expect(env.cookie.sameSite).toBe('lax');
  });

  it('requires JWT secrets in development mode', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'development',
        MONGODB_URI: 'mongodb://127.0.0.1:27017/issueflow',
      }),
    ).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('allows omitting MONGODB_URI in test mode', () => {
    const env = parseEnv({ NODE_ENV: 'test' });
    expect(env.isTest).toBe(true);
    expect(env.mongodbUri).toBeNull();
  });

  it('requires MONGODB_URI in development mode', () => {
    expect(() => parseEnv({ NODE_ENV: 'development' })).toThrow(/MONGODB_URI/);
  });

  it('rejects invalid MongoDB URI scheme', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'development',
        MONGODB_URI: 'http://localhost:27017/issueflow',
      }),
    ).toThrow(/mongodb:\/\//);
  });

  it('rejects invalid PORT and FRONTEND_URL', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'test',
        PORT: '99999',
      }),
    ).toThrow(/PORT/);

    expect(() =>
      parseEnv({
        NODE_ENV: 'test',
        FRONTEND_URL: 'not-a-url',
      }),
    ).toThrow(/FRONTEND_URL/);
  });

  it('accepts comma-separated FRONTEND_URL origins and rejects any invalid entry', () => {
    const env = parseEnv({
      NODE_ENV: 'test',
      FRONTEND_URL: 'http://localhost:5173, https://app.issueflow.example.com/',
    });
    expect(env.frontendUrl).toBe('http://localhost:5173, https://app.issueflow.example.com');

    expect(() =>
      parseEnv({
        NODE_ENV: 'test',
        FRONTEND_URL: 'http://localhost:5173, invalid-origin',
      }),
    ).toThrow(/FRONTEND_URL/);
  });

  it('accepts a valid production configuration with secure defaults', () => {
    const env = parseEnv({
      NODE_ENV: 'production',
      MONGODB_URI: 'mongodb+srv://cluster.example.net/issueflow',
      FRONTEND_URL: 'https://issueflow.example.com',
      JWT_ACCESS_SECRET: VALID_ACCESS,
      JWT_REFRESH_SECRET: VALID_REFRESH,
    });

    expect(env.isProduction).toBe(true);
    expect(env.cookie.secure).toBe(true);
    expect(env.jwt.accessSecret).toBe(VALID_ACCESS);
  });

  it('rejects missing, short, or identical JWT secrets in production', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
        MONGODB_URI: 'mongodb://127.0.0.1:27017/issueflow',
      }),
    ).toThrow(/JWT_ACCESS_SECRET/);

    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
        MONGODB_URI: 'mongodb://127.0.0.1:27017/issueflow',
        JWT_ACCESS_SECRET: 'too-short',
        JWT_REFRESH_SECRET: VALID_REFRESH,
      }),
    ).toThrow(/JWT_ACCESS_SECRET/);

    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
        MONGODB_URI: 'mongodb://127.0.0.1:27017/issueflow',
        JWT_ACCESS_SECRET: VALID_ACCESS,
        JWT_REFRESH_SECRET: VALID_ACCESS,
      }),
    ).toThrow(/distinct/);
  });

  it('never leaks raw secret values in validation error messages', () => {
    const weakSecret = 'super-sensitive-short-secret';
    try {
      parseEnv({
        NODE_ENV: 'production',
        MONGODB_URI: 'mongodb://127.0.0.1:27017/issueflow',
        JWT_ACCESS_SECRET: weakSecret,
        JWT_REFRESH_SECRET: VALID_REFRESH,
      });
      throw new Error('Expected parseEnv to throw');
    } catch (err) {
      expect(err.message).not.toContain(weakSecret);
    }
  });

  it('rejects insecure cookies in production or with SameSite=none', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
        MONGODB_URI: 'mongodb://127.0.0.1:27017/issueflow',
        JWT_ACCESS_SECRET: VALID_ACCESS,
        JWT_REFRESH_SECRET: VALID_REFRESH,
        COOKIE_SECURE: 'false',
      }),
    ).toThrow(/COOKIE_SECURE/);

    expect(() =>
      parseEnv({
        NODE_ENV: 'development',
        MONGODB_URI: 'mongodb://127.0.0.1:27017/issueflow',
        JWT_ACCESS_SECRET: VALID_ACCESS,
        JWT_REFRESH_SECRET: VALID_REFRESH,
        COOKIE_SAME_SITE: 'none',
        COOKIE_SECURE: 'false',
      }),
    ).toThrow(/COOKIE_SECURE/);
  });
});
