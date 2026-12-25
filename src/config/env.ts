import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(8000),
  API_PREFIX: z.string().default('/api/v1'),
  CORS_ORIGIN: z.string().default('http://localhost:3000,https://mindora-ai-frontend-beta.vercel.app'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

  JWT_ACCESS_SECRET: z.string().min(16, 'JWT_ACCESS_SECRET must be at least 16 characters'),
  JWT_REFRESH_SECRET: z.string().min(16, 'JWT_REFRESH_SECRET must be at least 16 characters'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(4).max(15).default(10),

  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(400),
  AI_RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(60),

  UPLOAD_MAX_FILE_SIZE_MB: z.coerce.number().positive().default(10),
  UPLOAD_DIR: z.string().default('uploads'),

  AI_PROVIDER: z.enum(['gemini', 'openai', 'mock']).default('gemini'),
  AI_DEFAULT_MODEL_GEMINI: z.string().default('gemini-3.5-flash-lite'),
  AI_EMBEDDING_MODEL_GEMINI: z.string().default('gemini-embedding-001'),
  AI_DEFAULT_MODEL_OPENAI: z.string().default('gpt-4o-mini'),
  AI_EMBEDDING_MODEL_OPENAI: z.string().default('text-embedding-3-small'),
  GEMINI_API_KEY: z.string().optional().default(''),
  OPENAI_API_KEY: z.string().optional().default(''),

  DEFAULT_DAILY_AI_REQUEST_LIMIT: z.coerce.number().int().positive().default(100),
  DEFAULT_MONTHLY_AI_TOKEN_LIMIT: z.coerce.number().int().positive().default(500000),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('❌ Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
