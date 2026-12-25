import { ZodTypeAny } from 'zod';
import { env } from '../../config/env';
import { prisma } from '../../db/prisma';
import { AppError } from '../../errors/AppError';
import { GeminiProvider } from './gemini.provider';
import { MockAiProvider } from './mock.provider';
import { OpenAiProvider } from './openai.provider';
import { AiChatRequest, AiChatResponse, AiProviderInterface, AiStreamChunk } from './types';

function createProvider(): AiProviderInterface {
  switch (env.AI_PROVIDER) {
    case 'gemini':
      return new GeminiProvider();
    case 'openai':
      return new OpenAiProvider();
    case 'mock':
    default:
      return new MockAiProvider();
  }
}

const providerInstance: AiProviderInterface = createProvider();

const MAX_CONCURRENT_AI = 10;
const MAX_QUEUED_AI = 30;
let activeAiCalls = 0;
const aiWaitQueue: Array<() => void> = [];

async function acquireAiSlot(signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    throw new AppError('Request was cancelled.', 499, 'REQUEST_CANCELLED');
  }
  if (activeAiCalls < MAX_CONCURRENT_AI) {
    activeAiCalls += 1;
    return;
  }
  if (aiWaitQueue.length >= MAX_QUEUED_AI) {
    throw new AppError(
      'AI service is currently at capacity. Please retry shortly.',
      503,
      'AI_OVERLOADED'
    );
  }

  await new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      const idx = aiWaitQueue.indexOf(grant);
      if (idx !== -1) aiWaitQueue.splice(idx, 1);
      reject(new AppError('Request was cancelled.', 499, 'REQUEST_CANCELLED'));
    };

    const grant = () => {
      signal?.removeEventListener('abort', onAbort);
      activeAiCalls += 1;
      resolve();
    };

    signal?.addEventListener('abort', onAbort, { once: true });
    aiWaitQueue.push(grant);
  });
}

function releaseAiSlot(): void {
  activeAiCalls = Math.max(0, activeAiCalls - 1);
  const next = aiWaitQueue.shift();
  if (next) {
    next();
  }
}

export function getAiConcurrencyStats() {
  return {
    provider: providerInstance.name,
    activeCalls: activeAiCalls,
    queuedCalls: aiWaitQueue.length,
    maxConcurrent: MAX_CONCURRENT_AI,
  };
}

function estimateCostUsd(provider: string, totalTokens: number): number {
  if (provider === 'mock') return 0;
  // Conservative blended estimate ($0.0005 per 1K tokens)
  return Number(((totalTokens / 1000) * 0.0005).toFixed(6));
}

export const aiService = {
  getProviderName(): string {
    return providerInstance.name;
  },

  async assertQuota(userId: string): Promise<void> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { dailyAiLimit: true, monthlyTokenLimit: true },
    });

    if (!user) {
      throw AppError.unauthorized('User not found');
    }

    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);

    const startOfMonth = new Date();
    startOfMonth.setUTCDate(1);
    startOfMonth.setUTCHours(0, 0, 0, 0);

    const [dailyCount, monthlyUsage] = await Promise.all([
      prisma.aiUsageLog.count({
        where: { userId, createdAt: { gte: startOfDay }, success: true },
      }),
      prisma.aiUsageLog.aggregate({
        where: { userId, createdAt: { gte: startOfMonth }, success: true },
        _sum: { totalTokens: true },
      }),
    ]);

    if (dailyCount >= user.dailyAiLimit) {
      throw AppError.tooManyRequests(
        `Daily AI request quota (${user.dailyAiLimit}) exceeded`,
        'DAILY_AI_QUOTA_EXCEEDED'
      );
    }

    const monthlyTokens = monthlyUsage._sum.totalTokens ?? 0;
    if (monthlyTokens >= user.monthlyTokenLimit) {
      throw AppError.tooManyRequests(
        `Monthly AI token quota (${user.monthlyTokenLimit}) exceeded`,
        'MONTHLY_AI_QUOTA_EXCEEDED'
      );
    }
  },

  async logUsage(params: {
    userId: string;
    provider: string;
    model: string;
    feature: string;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    latencyMs: number;
    success: boolean;
    errorMessage?: string;
  }): Promise<void> {
    await prisma.aiUsageLog.create({
      data: {
        userId: params.userId,
        provider: params.provider,
        model: params.model,
        feature: params.feature,
        promptTokens: params.promptTokens,
        completionTokens: params.completionTokens,
        totalTokens: params.totalTokens,
        estimatedCostUsd: estimateCostUsd(params.provider, params.totalTokens),
        latencyMs: params.latencyMs,
        success: params.success,
        errorMessage: params.errorMessage,
      },
    });
  },

  async chat(userId: string, feature: string, request: AiChatRequest): Promise<AiChatResponse> {
    await this.assertQuota(userId);
    await acquireAiSlot(request.signal);
    const start = Date.now();

    try {
      const response = await providerInstance.chat(request);
      await this.logUsage({
        userId,
        provider: response.provider,
        model: response.model,
        feature,
        promptTokens: response.usage.promptTokens,
        completionTokens: response.usage.completionTokens,
        totalTokens: response.usage.totalTokens,
        latencyMs: Date.now() - start,
        success: true,
      });
      return response;
    } catch (error) {
      await this.logUsage({
        userId,
        provider: providerInstance.name,
        model: providerInstance.defaultModel,
        feature,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        latencyMs: Date.now() - start,
        success: false,
        errorMessage: error instanceof Error ? error.message : 'Unknown AI error',
      });
      throw error;
    } finally {
      releaseAiSlot();
    }
  },

  async *streamChat(userId: string, feature: string, request: AiChatRequest): AsyncIterable<AiStreamChunk> {
    await this.assertQuota(userId);
    await acquireAiSlot(request.signal);
    const start = Date.now();
    let collectedLength = 0;

    try {
      for await (const chunk of providerInstance.streamChat(request)) {
        collectedLength += chunk.delta.length;
        if (chunk.done) {
          const promptTokens =
            chunk.usage?.promptTokens ?? Math.ceil(request.messages.map((m) => m.content).join(' ').length / 4);
          const completionTokens = chunk.usage?.completionTokens ?? Math.ceil(collectedLength / 4);
          const totalTokens = chunk.usage?.totalTokens ?? promptTokens + completionTokens;

          await this.logUsage({
            userId,
            provider: providerInstance.name,
            model: providerInstance.defaultModel,
            feature,
            promptTokens,
            completionTokens,
            totalTokens,
            latencyMs: Date.now() - start,
            success: true,
          });
        }
        yield chunk;
      }
    } catch (error) {
      await this.logUsage({
        userId,
        provider: providerInstance.name,
        model: providerInstance.defaultModel,
        feature,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        latencyMs: Date.now() - start,
        success: false,
        errorMessage: error instanceof Error ? error.message : 'Unknown AI stream error',
      });
      throw error;
    } finally {
      releaseAiSlot();
    }
  },

  async generateStructuredJson<T>(
    userId: string,
    feature: string,
    request: Omit<AiChatRequest, 'jsonMode'>,
    schema: ZodTypeAny,
    fallbackBuilder: () => T
  ): Promise<{ data: T; model: string; provider: string }> {
    const response = await this.chat(userId, feature, { ...request, jsonMode: true });

    if (response.provider === 'mock') {
      return { data: fallbackBuilder(), model: response.model, provider: response.provider };
    }

    try {
      const cleaned = response.text
        .replace(/^```json\s*/i, '')
        .replace(/```$/i, '')
        .trim();
      const parsedJson = JSON.parse(cleaned);
      const validated = schema.parse(parsedJson) as T;
      return { data: validated, model: response.model, provider: response.provider };
    } catch {
      return { data: fallbackBuilder(), model: response.model, provider: response.provider };
    }
  },

  async embed(userId: string, feature: string, texts: string[]): Promise<number[][]> {
    await this.assertQuota(userId);
    const start = Date.now();
    try {
      const result = await providerInstance.embed(texts);
      await this.logUsage({
        userId,
        provider: providerInstance.name,
        model: result.model,
        feature,
        promptTokens: result.totalTokens,
        completionTokens: 0,
        totalTokens: result.totalTokens,
        latencyMs: Date.now() - start,
        success: true,
      });
      return result.embeddings;
    } catch (error) {
      await this.logUsage({
        userId,
        provider: providerInstance.name,
        model: providerInstance.embeddingModel,
        feature,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        latencyMs: Date.now() - start,
        success: false,
        errorMessage: error instanceof Error ? error.message : 'Embedding error',
      });
      throw error;
    }
  },
};
