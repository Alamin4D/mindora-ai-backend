import { GoogleGenAI } from '@google/genai';
import { env } from '../../config/env';
import { AppError } from '../../errors/AppError';
import { AiChatRequest, AiChatResponse, AiProviderInterface, AiStreamChunk, AiTokenUsage } from './types';

interface GeminiLikeError {
  status?: number;
  code?: string | number;
  message?: string;
}

export function mapGeminiError(error: unknown): AppError {
  if (error instanceof AppError) {
    return error;
  }

  const errObj = error as GeminiLikeError;
  const status = typeof errObj?.status === 'number' ? errObj.status : undefined;
  const message = typeof errObj?.message === 'string' ? errObj.message : '';
  const lower = message.toLowerCase();

  if (env.NODE_ENV !== 'test') {
    console.error('[GeminiProvider] API error:', {
      status: status ?? 'unknown',
      code: errObj?.code ?? 'unknown',
    });
  }

  if (
    status === 401 ||
    status === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('permission_denied')
  ) {
    return AppError.internal(
      'Gemini authentication failed. Check server API key configuration.',
      'AI_AUTH_ERROR'
    );
  }

  if (status === 429 || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return AppError.tooManyRequests(
      'Gemini free-tier rate limit or quota reached. Please try again shortly.',
      'AI_PROVIDER_RATE_LIMIT'
    );
  }

  if (status === 404 || lower.includes('not_found') || lower.includes('no longer available')) {
    return new AppError(
      'Configured Gemini model is unavailable or not accessible for this API key.',
      502,
      'AI_MODEL_ACCESS_ERROR'
    );
  }

  if (status === 408 || status === 504 || lower.includes('deadline_exceeded') || lower.includes('timed out') || lower.includes('aborted')) {
    return new AppError('Gemini request timed out or was cancelled. Please try again.', 504, 'AI_PROVIDER_TIMEOUT');
  }

  return new AppError('Gemini AI provider is temporarily unavailable.', 502, 'AI_PROVIDER_ERROR');
}

function isTransientGeminiError(error: unknown): boolean {
  const errObj = error as GeminiLikeError;
  const status = typeof errObj?.status === 'number' ? errObj.status : undefined;
  const message = typeof errObj?.message === 'string' ? errObj.message.toLowerCase() : '';
  return status === 429 || status === 503 || message.includes('unavailable');
}

async function withGeminiTimeoutAndRetry<T>(
  fn: (signal: AbortSignal) => Promise<T>,
  options: { timeoutMs?: number; signal?: AbortSignal; maxRetries?: number } = {}
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? 30000;
  const maxRetries = options.maxRetries ?? 2;
  let attempt = 0;

  while (true) {
    if (options.signal?.aborted) {
      throw new AppError('Request was cancelled by client.', 499, 'REQUEST_CANCELLED');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('Gemini request timed out')), timeoutMs);
    const onExternalAbort = () => controller.abort(options.signal?.reason);
    options.signal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      return await fn(controller.signal);
    } catch (error) {
      if (options.signal?.aborted) {
        throw new AppError('Request was cancelled by client.', 499, 'REQUEST_CANCELLED');
      }
      if (!isTransientGeminiError(error) || attempt >= maxRetries) {
        throw error;
      }
      const jitter = Math.floor(Math.random() * 250);
      const backoff = Math.min(4000, 400 * Math.pow(2, attempt) + jitter);
      attempt += 1;
      await new Promise((resolve) => setTimeout(resolve, backoff));
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', onExternalAbort);
    }
  }
}

export class GeminiProvider implements AiProviderInterface {
  public readonly name = 'gemini' as const;
  public readonly defaultModel = env.AI_DEFAULT_MODEL_GEMINI;
  public readonly embeddingModel = env.AI_EMBEDDING_MODEL_GEMINI;
  private client: GoogleGenAI | null = null;

  private getClient(): GoogleGenAI {
    if (!env.GEMINI_API_KEY) {
      throw AppError.internal('GEMINI_API_KEY is not configured on the server', 'AI_CONFIG_ERROR');
    }
    if (!this.client) {
      this.client = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
    }
    return this.client;
  }

  private formatPrompt(request: AiChatRequest): { systemInstruction?: string; contents: string } {
    const systemParts = request.messages.filter((m) => m.role === 'system').map((m) => m.content);
    const conversation = request.messages
      .filter((m) => m.role !== 'system')
      .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
      .join('\n\n');

    return {
      systemInstruction: systemParts.length > 0 ? systemParts.join('\n\n') : undefined,
      contents: conversation,
    };
  }

  async chat(request: AiChatRequest): Promise<AiChatResponse> {
    try {
      const client = this.getClient();
      const { systemInstruction, contents } = this.formatPrompt(request);

      const response = await withGeminiTimeoutAndRetry(
        (abortSignal) =>
          client.models.generateContent({
            model: this.defaultModel,
            contents,
            config: {
              systemInstruction,
              temperature: request.temperature ?? 0.4,
              maxOutputTokens: request.maxTokens ?? 2048,
              abortSignal,
              ...(request.jsonMode ? { responseMimeType: 'application/json' } : {}),
            },
          }),
        { timeoutMs: request.timeoutMs, signal: request.signal }
      );

      const text = response.text ?? '';
      const promptTokens = response.usageMetadata?.promptTokenCount ?? 0;
      const completionTokens = response.usageMetadata?.candidatesTokenCount ?? 0;
      const totalTokens = response.usageMetadata?.totalTokenCount ?? promptTokens + completionTokens;

      return {
        text,
        model: this.defaultModel,
        provider: this.name,
        usage: { promptTokens, completionTokens, totalTokens },
      };
    } catch (error) {
      throw mapGeminiError(error);
    }
  }

  async *streamChat(request: AiChatRequest): AsyncIterable<AiStreamChunk> {
    try {
      const client = this.getClient();
      const { systemInstruction, contents } = this.formatPrompt(request);

      const stream = await withGeminiTimeoutAndRetry(
        (abortSignal) =>
          client.models.generateContentStream({
            model: this.defaultModel,
            contents,
            config: {
              systemInstruction,
              temperature: request.temperature ?? 0.4,
              maxOutputTokens: request.maxTokens ?? 2048,
              abortSignal,
            },
          }),
        { timeoutMs: request.timeoutMs, signal: request.signal, maxRetries: 1 }
      );

      let finalUsage: AiTokenUsage | undefined;

      for await (const chunk of stream) {
        if (request.signal?.aborted) {
          break;
        }
        if (chunk.usageMetadata) {
          const promptTokens = chunk.usageMetadata.promptTokenCount ?? 0;
          const completionTokens = chunk.usageMetadata.candidatesTokenCount ?? 0;
          finalUsage = {
            promptTokens,
            completionTokens,
            totalTokens: chunk.usageMetadata.totalTokenCount ?? promptTokens + completionTokens,
          };
        }
        const delta = chunk.text ?? '';
        if (delta) {
          yield { delta, done: false };
        }
      }

      yield { delta: '', done: true, usage: finalUsage };
    } catch (error) {
      throw mapGeminiError(error);
    }
  }

  async embed(texts: string[]): Promise<{ embeddings: number[][]; model: string; totalTokens: number }> {
    try {
      const client = this.getClient();
      const embeddings: number[][] = [];

      for (const text of texts) {
        const result = await client.models.embedContent({
          model: this.embeddingModel,
          contents: text,
        });
        const values = result.embeddings?.[0]?.values ?? [];
        embeddings.push(values);
      }

      const totalTokens = texts.reduce((sum, t) => sum + Math.ceil(t.length / 4), 0);
      return { embeddings, model: this.embeddingModel, totalTokens };
    } catch (error) {
      throw mapGeminiError(error);
    }
  }
}
