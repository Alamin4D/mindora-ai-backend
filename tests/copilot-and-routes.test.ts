import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { GeminiProvider, mapGeminiError } from '../src/services/ai/gemini.provider';
import {
  isQuotaError,
  isTransientRateLimitError,
  mapOpenAiError,
  OpenAiProvider,
} from '../src/services/ai/openai.provider';
import { signAccessToken } from '../src/utils/jwt';

describe('Copilot Streaming, Frontend Route Registration & OpenAI Guardrails', () => {
  const app = createApp();

  it('rejects unauthenticated POST /api/v1/copilot/chat/stream with 401', async () => {
    const res = await request(app).post('/api/v1/copilot/chat/stream').send({
      mode: 'general',
      message: 'Help me prioritize today',
    });
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });

  it('validates all frontend route groups require authentication instead of returning 404', async () => {
    const protectedEndpoints: Array<{ method: 'get' | 'post' | 'patch' | 'put' | 'delete'; path: string }> = [
      { method: 'get', path: '/api/v1/dashboard/summary' },
      { method: 'get', path: '/api/v1/copilot/sessions' },
      { method: 'get', path: '/api/v1/planner/tasks' },
      { method: 'get', path: '/api/v1/planner/projects' },
      { method: 'get', path: '/api/v1/planner/goals' },
      { method: 'get', path: '/api/v1/career/resume-analysis/latest' },
      { method: 'get', path: '/api/v1/documents' },
      { method: 'get', path: '/api/v1/documents/search?q=test' },
      { method: 'get', path: '/api/v1/study/decks' },
      { method: 'get', path: '/api/v1/analytics/productivity?rangeDays=7' },
      { method: 'get', path: '/api/v1/studio/history' },
      { method: 'get', path: '/api/v1/workflows' },
      { method: 'get', path: '/api/v1/workflows/logs' },
      { method: 'get', path: '/api/v1/settings/notifications' },
      { method: 'get', path: '/api/v1/settings/usage' },
      { method: 'get', path: '/api/v1/notifications' },
    ];

    for (const ep of protectedEndpoints) {
      const res = await request(app)[ep.method](ep.path);
      expect(res.status, `Expected 401 for ${ep.method.toUpperCase()} ${ep.path}, got ${res.status}`).toBe(401);
    }
  });

  it('rejects invalid token cleanly without leaking secrets', async () => {
    const fakeToken = signAccessToken({ id: '00000000-0000-0000-0000-000000000000', email: 'none@mindora.ai', role: 'USER' });
    const res = await request(app)
      .post('/api/v1/copilot/chat/stream')
      .set('Authorization', `Bearer ${fakeToken}`)
      .send({ mode: 'general', message: 'Hello' });
    expect(res.status).toBe(401);
  });

  it('OpenAiProvider throws AI_CONFIG_ERROR when OPENAI_API_KEY is not configured', async () => {
    const originalKey = env.OPENAI_API_KEY;
    env.OPENAI_API_KEY = '';
    try {
      const provider = new OpenAiProvider();
      await expect(
        provider.chat({ messages: [{ role: 'user', content: 'Hello' }] })
      ).rejects.toMatchObject({
        code: 'AI_CONFIG_ERROR',
        statusCode: 500,
      });
    } finally {
      env.OPENAI_API_KEY = originalKey;
    }
  });

  it('classifies OpenAI 429 insufficient_quota separately from transient rate limits', () => {
    const quotaErr = {
      status: 429,
      code: 'credit_balance_exhausted',
      type: 'insufficient_quota',
    };
    expect(isQuotaError(quotaErr)).toBe(true);
    expect(isTransientRateLimitError(quotaErr)).toBe(false);
    expect(mapOpenAiError(quotaErr)).toMatchObject({
      code: 'AI_INSUFFICIENT_QUOTA',
      statusCode: 429,
    });

    const rateLimitErr = {
      status: 429,
      code: 'rate_limit_exceeded',
      type: 'requests',
    };
    expect(isQuotaError(rateLimitErr)).toBe(false);
    expect(isTransientRateLimitError(rateLimitErr)).toBe(true);
    expect(mapOpenAiError(rateLimitErr)).toMatchObject({
      code: 'AI_PROVIDER_RATE_LIMIT',
      statusCode: 429,
    });

    expect(mapOpenAiError({ status: 401 })).toMatchObject({ code: 'AI_AUTH_ERROR', statusCode: 500 });
    expect(mapOpenAiError({ status: 404, code: 'model_not_found' })).toMatchObject({
      code: 'AI_MODEL_ACCESS_ERROR',
      statusCode: 502,
    });
    expect(mapOpenAiError({ code: 'ETIMEDOUT' })).toMatchObject({
      code: 'AI_PROVIDER_TIMEOUT',
      statusCode: 504,
    });
  });

  it('GeminiProvider throws AI_CONFIG_ERROR when GEMINI_API_KEY is missing and maps API errors safely', async () => {
    const originalKey = env.GEMINI_API_KEY;
    env.GEMINI_API_KEY = '';
    try {
      const provider = new GeminiProvider();
      await expect(
        provider.chat({ messages: [{ role: 'user', content: 'Hello' }] })
      ).rejects.toMatchObject({
        code: 'AI_CONFIG_ERROR',
        statusCode: 500,
      });
    } finally {
      env.GEMINI_API_KEY = originalKey;
    }

    expect(mapGeminiError({ status: 429, message: 'RESOURCE_EXHAUSTED' })).toMatchObject({
      code: 'AI_PROVIDER_RATE_LIMIT',
      statusCode: 429,
    });
    expect(mapGeminiError({ status: 403, message: 'API_KEY_INVALID' })).toMatchObject({
      code: 'AI_AUTH_ERROR',
      statusCode: 500,
    });
    expect(mapGeminiError({ status: 404, message: 'NOT_FOUND' })).toMatchObject({
      code: 'AI_MODEL_ACCESS_ERROR',
      statusCode: 502,
    });
  });
});
