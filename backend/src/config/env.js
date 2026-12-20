import dotenv from 'dotenv';
import { z } from 'zod';

const NODE_ENV_VALUES = ['development', 'test', 'production'];
const SAME_SITE_VALUES = ['lax', 'strict', 'none'];

const booleanFromEnv = z
  .union([z.boolean(), z.enum(['true', 'false'])])
  .transform((val) => val === true || val === 'true');

const mongoUriSchema = z
  .string()
  .trim()
  .min(1, 'MONGODB_URI is required')
  .refine((val) => val.startsWith('mongodb://') || val.startsWith('mongodb+srv://'), {
    message: 'MONGODB_URI must start with mongodb:// or mongodb+srv://',
  });

const httpOriginSchema = z
  .string()
  .trim()
  .refine(
    (val) => {
      const origins = val
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean);
      if (origins.length === 0) {
        return false;
      }
      return origins.every((origin) => {
        try {
          const parsed = new URL(origin);
          return parsed.protocol === 'http:' || parsed.protocol === 'https:';
        } catch {
          return false;
        }
      });
    },
    { message: 'FRONTEND_URL must contain valid http(s) URL(s)' },
  );

const envSchema = z
  .object({
    NODE_ENV: z.enum(NODE_ENV_VALUES).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(5000),
    MONGODB_URI: mongoUriSchema.optional(),
    MONGODB_SERVER_SELECTION_TIMEOUT_MS: z.coerce.number().int().min(500).max(60000).default(5000),
    FRONTEND_URL: httpOriginSchema.default('http://localhost:5173'),
    JWT_ACCESS_SECRET: z.string().min(32).optional(),
    JWT_REFRESH_SECRET: z.string().min(32).optional(),
    JWT_ACCESS_EXPIRES_IN: z.string().trim().min(1).default('15m'),
    JWT_REFRESH_EXPIRES_IN: z.string().trim().min(1).default('7d'),
    COOKIE_SECURE: booleanFromEnv.optional(),
    COOKIE_SAME_SITE: z.enum(SAME_SITE_VALUES).default('lax'),
    RATE_LIMIT_WINDOW_MS: z.coerce
      .number()
      .int()
      .min(1000)
      .default(15 * 60 * 1000),
    RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(300),
  })
  .superRefine((data, ctx) => {
    const isProd = data.NODE_ENV === 'production';
    const isDev = data.NODE_ENV === 'development';

    if ((isProd || isDev) && !data.MONGODB_URI) {
      ctx.addIssue({
        code: 'custom',
        path: ['MONGODB_URI'],
        message: 'MONGODB_URI is required in development and production environments',
      });
    }

    if (isProd || isDev) {
      if (!data.JWT_ACCESS_SECRET) {
        ctx.addIssue({
          code: 'custom',
          path: ['JWT_ACCESS_SECRET'],
          message: 'JWT_ACCESS_SECRET (min 32 chars) is required',
        });
      }

      if (!data.JWT_REFRESH_SECRET) {
        ctx.addIssue({
          code: 'custom',
          path: ['JWT_REFRESH_SECRET'],
          message: 'JWT_REFRESH_SECRET (min 32 chars) is required',
        });
      }

      if (
        data.JWT_ACCESS_SECRET &&
        data.JWT_REFRESH_SECRET &&
        data.JWT_ACCESS_SECRET === data.JWT_REFRESH_SECRET
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['JWT_REFRESH_SECRET'],
          message: 'JWT_REFRESH_SECRET must be distinct from JWT_ACCESS_SECRET',
        });
      }
    }

    if (isProd && data.COOKIE_SECURE === false) {
      ctx.addIssue({
        code: 'custom',
        path: ['COOKIE_SECURE'],
        message: 'COOKIE_SECURE cannot be false in production',
      });
    }

    if (data.COOKIE_SAME_SITE === 'none' && data.COOKIE_SECURE === false) {
      ctx.addIssue({
        code: 'custom',
        path: ['COOKIE_SECURE'],
        message: 'COOKIE_SECURE must be true when COOKIE_SAME_SITE is "none"',
      });
    }
  });

/**
 * Pure environment parser used by runtime startup and unit tests.
 * Never prints secret values in error messages.
 */
export function parseEnv(rawEnv = process.env) {
  const result = envSchema.safeParse(rawEnv);

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }

  const data = result.data;
  const isProduction = data.NODE_ENV === 'production';
  const isTest = data.NODE_ENV === 'test';
  const isDevelopment = data.NODE_ENV === 'development';

  return Object.freeze({
    nodeEnv: data.NODE_ENV,
    isProduction,
    isTest,
    isDevelopment,
    port: data.PORT,
    mongodbUri: data.MONGODB_URI ?? null,
    mongoServerSelectionTimeoutMs: data.MONGODB_SERVER_SELECTION_TIMEOUT_MS,
    frontendUrl: data.FRONTEND_URL.replace(/\/+$/, ''),
    jwt: Object.freeze({
      accessSecret: data.JWT_ACCESS_SECRET ?? null,
      refreshSecret: data.JWT_REFRESH_SECRET ?? null,
      accessExpiresIn: data.JWT_ACCESS_EXPIRES_IN,
      refreshExpiresIn: data.JWT_REFRESH_EXPIRES_IN,
    }),
    cookie: Object.freeze({
      secure: data.COOKIE_SECURE ?? isProduction,
      sameSite: data.COOKIE_SAME_SITE,
    }),
    rateLimit: Object.freeze({
      windowMs: data.RATE_LIMIT_WINDOW_MS,
      max: data.RATE_LIMIT_MAX,
    }),
  });
}

let cachedEnv = null;

/**
 * Loads `.env` (outside test mode unless overridden) and returns validated config.
 */
export function loadEnv() {
  if (cachedEnv) {
    return cachedEnv;
  }

  if (process.env.NODE_ENV !== 'test') {
    dotenv.config({ quiet: true });
  }

  cachedEnv = parseEnv(process.env);
  return cachedEnv;
}

export function resetEnvCache() {
  cachedEnv = null;
}
