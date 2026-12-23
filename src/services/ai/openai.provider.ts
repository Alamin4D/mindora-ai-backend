import OpenAI from 'openai';
import { env } from '../../config/env';
import { AppError } from '../../errors/AppError';
import { AiChatRequest, AiChatResponse, AiProviderInterface, AiStreamChunk, AiTokenUsage } from './types';

interface OpenAiLikeError {
  status?: number;
  code?: string | null;
  type?: string | null;
  message?: string;
  headers?: { get?: (name: string) => string | null } | Record<string, string | undefined>;
}

const QUOTA_CODES = new Set([
  'insufficient_quota',
  'credit_balance_exhausted',
  'billing_hard_limit_reached',
]);

export function isQuotaError(error: unknown): boolean {
  const err = error as OpenAiLikeError;
  return Boolean(
    err?.status === 429 &&
      ((err.type && QUOTA_CODES.has(err.type)) || (err.code && QUOTA_CODES.has(err.code)))
  );
}

export function isTransientRateLimitError(error: unknown): boolean {
  const err = error as OpenAiLikeError;
  return err?.status === 429 && !isQuotaError(error);
}

function getRetryAfterMs(error: unknown): number | null {
  const err = error as OpenAiLikeError;
  if (!err?.headers) return null;

  let rawMs: string | null | undefined;
  let rawSec: string | null | undefined;

  if (typeof err.headers.get === 'function') {
    rawMs = err.headers.get('retry-after-ms');
    rawSec = err.headers.get('retry-after');
  } else {
    const record = err.headers as Record<string, string | undefined>;
    rawMs = record['retry-after-ms'];
    rawSec = record['retry-after'];
  }

  if (rawMs && Number.isFinite(Number(rawMs))) {
    return Math.min(5000, Math.max(100, Number(rawMs)));
  }
  if (rawSec && Number.isFinite(Number(rawSec))) {
    return Math.min(5000, Math.max(100, Number(rawSec) * 1000));
  }
  return null;
}

export function mapOpenAiError(error: unknown): AppError {
  if (error instanceof AppError) {
    return error;
  }

  const errObj = error as OpenAiLikeError;
  const status = errObj?.status;
  const code = errObj?.code ?? undefined;
  const type = errObj?.type ?? undefined;

  if (env.NODE_ENV !== 'test') {
    console.error('[OpenAiProvider] API error:', {
      status: status ?? 'unknown',
      code: code ?? 'unknown',
      type: type ?? 'unknown',
    });
  }

  if (status === 401 || status === 403) {
    return AppError.internal(
      'OpenAI authentication failed. Check server API key configuration.',
      'AI_AUTH_ERROR'
    );
  }

  if (status === 429) {
    if (isQuotaError(error)) {
      return AppError.tooManyRequests(
        'OpenAI API quota or credit balance is exhausted. Please add billing credits in your OpenAI account.',
        'AI_INSUFFICIENT_QUOTA'
      );
    }
    return AppError.tooManyRequests(
      'OpenAI rate limit reached. Please try again shortly.',
      'AI_PROVIDER_RATE_LIMIT'
    );
  }

  if (status === 404 || code === 'model_not_found') {
    return new AppError(
      'Configured OpenAI model is unavailable or not accessible for this API key.',
      502,
      'AI_MODEL_ACCESS_ERROR'
    );
  }

  if (status === 408 || code === 'ETIMEDOUT' || code === 'ECONNABORTED') {
    return new AppError('OpenAI request timed out. Please try again.', 504, 'AI_PROVIDER_TIMEOUT');
  }

  return new AppError('AI provider is temporarily unavailable.', 502, 'AI_PROVIDER_ERROR');
}

async function withRateLimitRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (error) {
      if (!isTransientRateLimitError(error) || attempt >= maxRetries) {
        throw error;
      }
      const retryAfter = getRetryAfterMs(error);
      const backoff = retryAfter ?? Math.min(5000, 500 * Math.pow(2, attempt));
      attempt += 1;
      await new Promise((resolve) => setTimeout(resolve, backoff));
    }
  }
}

export class OpenAiProvider implements AiProviderInterface {
  public readonly name = 'openai' as const;
  public readonly defaultModel = env.AI_DEFAULT_MODEL_OPENAI;
  public readonly embeddingModel = env.AI_EMBEDDING_MODEL_OPENAI;
  private client: OpenAI | null = null;

  private getClient(): OpenAI {
    if (!env.OPENAI_API_KEY) {
      throw AppError.internal('OPENAI_API_KEY is not configured on the server', 'AI_CONFIG_ERROR');
    }
    if (!this.client) {
      this.client = new OpenAI({
        apiKey: env.OPENAI_API_KEY,
        timeout: 30000,
        maxRetries: 0,
      });
    }
    return this.client;
  }

  async chat(request: AiChatRequest): Promise<AiChatResponse> {
    try {
      const client = this.getClient();
      const completion = await withRateLimitRetry(() =>
        client.chat.completions.create({
          model: this.defaultModel,
          messages: request.messages,
          temperature: request.temperature ?? 0.4,
          max_tokens: request.maxTokens ?? 2048,
          ...(request.jsonMode ? { response_format: { type: 'json_object' } } : {}),
        })
      );

      const text = completion.choices[0]?.message?.content ?? '';
      const promptTokens = completion.usage?.prompt_tokens ?? 0;
      const completionTokens = completion.usage?.completion_tokens ?? 0;
      const totalTokens = completion.usage?.total_tokens ?? promptTokens + completionTokens;

      return {
        text,
        model: this.defaultModel,
        provider: this.name,
        usage: { promptTokens, completionTokens, totalTokens },
      };
    } catch (error) {
      throw mapOpenAiError(error);
    }
  }

  async *streamChat(request: AiChatRequest): AsyncIterable<AiStreamChunk> {
    try {
      const client = this.getClient();
      const stream = await withRateLimitRetry(() =>
        client.chat.completions.create({
          model: this.defaultModel,
          messages: request.messages,
          temperature: request.temperature ?? 0.4,
          max_tokens: request.maxTokens ?? 2048,
          stream: true,
          stream_options: { include_usage: true },
        })
      );

      let finalUsage: AiTokenUsage | undefined;

      for await (const chunk of stream) {
        if (chunk.usage) {
          finalUsage = {
            promptTokens: chunk.usage.prompt_tokens ?? 0,
            completionTokens: chunk.usage.completion_tokens ?? 0,
            totalTokens: chunk.usage.total_tokens ?? 0,
          };
        }
        const delta = chunk.choices[0]?.delta?.content ?? '';
        if (delta) {
          yield { delta, done: false };
        }
      }

      yield { delta: '', done: true, usage: finalUsage };
    } catch (error) {
      throw mapOpenAiError(error);
    }
  }

  async embed(texts: string[]): Promise<{ embeddings: number[][]; model: string; totalTokens: number }> {
    try {
      const client = this.getClient();
      const response = await withRateLimitRetry(() =>
        client.embeddings.create({
          model: this.embeddingModel,
          input: texts,
        })
      );

      return {
        embeddings: response.data.map((d) => d.embedding),
        model: this.embeddingModel,
        totalTokens: response.usage?.total_tokens ?? texts.reduce((sum, t) => sum + Math.ceil(t.length / 4), 0),
      };
    } catch (error) {
      throw mapOpenAiError(error);
    }
  }
}
