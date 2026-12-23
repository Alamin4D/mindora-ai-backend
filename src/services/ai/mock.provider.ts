import crypto from 'crypto';
import { AiChatRequest, AiChatResponse, AiProviderInterface, AiStreamChunk } from './types';

function deterministicEmbedding(text: string, dims = 64): number[] {
  const vec = new Array<number>(dims).fill(0);
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  for (const token of tokens) {
    const hash = crypto.createHash('sha256').update(token).digest();
    const idx = hash[0] % dims;
    const sign = hash[1] % 2 === 0 ? 1 : -1;
    vec[idx] += sign * (1 + (hash[2] / 255));
  }

  const norm = Math.sqrt(vec.reduce((s, v) => s + v * v, 0)) || 1;
  return vec.map((v) => v / norm);
}

export class MockAiProvider implements AiProviderInterface {
  public readonly name = 'mock' as const;
  public readonly defaultModel = 'mindora-mock-v1';
  public readonly embeddingModel = 'mindora-mock-embed-v1';

  async chat(request: AiChatRequest): Promise<AiChatResponse> {
    const lastUserMessage = [...request.messages].reverse().find((m) => m.role === 'user')?.content ?? '';
    const promptTokens = Math.ceil(request.messages.map((m) => m.content).join(' ').length / 4);

    let text: string;
    if (request.jsonMode) {
      text = JSON.stringify({
        summary: `Structured response for: ${lastUserMessage.slice(0, 80)}`,
        mock: true,
      });
    } else {
      text = `Mindora AI (mock mode): Received your request regarding "${lastUserMessage.slice(0, 120)}".`;
    }

    const completionTokens = Math.ceil(text.length / 4);
    return {
      text,
      model: this.defaultModel,
      provider: this.name,
      usage: {
        promptTokens,
        completionTokens,
        totalTokens: promptTokens + completionTokens,
      },
    };
  }

  async *streamChat(request: AiChatRequest): AsyncIterable<AiStreamChunk> {
    const response = await this.chat(request);
    const words = response.text.split(' ');
    for (const word of words) {
      yield { delta: `${word} `, done: false };
    }
    yield { delta: '', done: true, usage: response.usage };
  }

  async embed(texts: string[]): Promise<{ embeddings: number[][]; model: string; totalTokens: number }> {
    const embeddings = texts.map((t) => deterministicEmbedding(t));
    const totalTokens = texts.reduce((sum, t) => sum + Math.ceil(t.length / 4), 0);
    return { embeddings, model: this.embeddingModel, totalTokens };
  }
}
