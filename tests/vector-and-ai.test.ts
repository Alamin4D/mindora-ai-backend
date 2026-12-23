import { describe, expect, it } from 'vitest';
import { AppError } from '../src/errors/AppError';
import { executeValidatedCopilotTool } from '../src/modules/copilot/copilot.tools';
import { MockAiProvider } from '../src/services/ai/mock.provider';
import { chunkText, cosineSimilarity, estimateTokenCount } from '../src/utils/vector';

describe('Vector Utilities, Mock AI Provider & Copilot Tool Validation', () => {
  it('chunks text and computes cosine similarity accurately', () => {
    const text = 'Mindora AI helps users manage tasks, goals, resumes, interviews, and study flashcards. '.repeat(20);
    const chunks = chunkText(text, 300, 50);
    expect(chunks.length).toBeGreaterThan(2);
    expect(estimateTokenCount('hello world')).toBeGreaterThan(0);

    expect(cosineSimilarity([1, 0, 0], [1, 0, 0])).toBeCloseTo(1, 5);
    expect(cosineSimilarity([1, 0, 0], [0, 1, 0])).toBeCloseTo(0, 5);
  });

  it('generates deterministic embeddings and streaming responses in MockAiProvider', async () => {
    const provider = new MockAiProvider();
    const { embeddings: [emb1, emb2] } = await provider.embed(['backend engineering', 'backend engineering']);
    expect(emb1.length).toBe(64);
    expect(cosineSimilarity(emb1, emb2)).toBeCloseTo(1, 5);

    const chunks: string[] = [];
    for await (const chunk of provider.streamChat({
      messages: [{ role: 'user', content: 'Plan my week' }],
    })) {
      if (chunk.delta) chunks.push(chunk.delta);
    }
    expect(chunks.join('').trim().length).toBeGreaterThan(10);
  });

  it('rejects unsupported or invalid Copilot tool calls before DB mutation', async () => {
    await expect(
      executeValidatedCopilotTool('user-1', 'drop_database', {})
    ).rejects.toThrowError(AppError);

    await expect(
      executeValidatedCopilotTool('user-1', 'create_task', { title: '' })
    ).rejects.toThrowError(AppError);

    await expect(
      executeValidatedCopilotTool('user-1', 'update_task_status', { taskId: 'not-a-uuid', status: 'DONE' })
    ).rejects.toThrowError(AppError);
  });
});
