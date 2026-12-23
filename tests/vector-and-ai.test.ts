import { describe, expect, it } from 'vitest';
import { AppError } from '../src/errors/AppError';
import { executeValidatedCopilotTool } from '../src/modules/copilot/copilot.tools';
import { extractTextFromBuffer } from '../src/modules/documents/documents.service';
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

  it('extracts text from plain text and valid PDF buffers without DOMMatrix or @napi-rs/canvas', async () => {
    const txt = await extractTextFromBuffer({
      mimetype: 'text/plain',
      originalname: 'notes.txt',
      buffer: Buffer.from('Mindora AI study notes', 'utf8'),
    });
    expect(txt).toBe('Mindora AI study notes');

    // Minimal valid 1-page PDF containing "Hello Mindora PDF"
    const minimalPdf = Buffer.from(
      '%PDF-1.1\n' +
        '1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n' +
        '2 0 obj<</Type/Pages/Count 1/Kids[3 0 R]>>endobj\n' +
        '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n' +
        '4 0 obj<</Length 44>>stream\nBT /F1 12 Tf 10 100 Td (Hello Mindora PDF) Tj ET\nendstream endobj\n' +
        '5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\n' +
        'xref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000054 00000 n \n0000000105 00000 n \n0000000222 00000 n \n0000000315 00000 n \n' +
        'trailer<</Size 6/Root 1 0 R>>\nstartxref\n383\n%%EOF',
      'utf8'
    );

    const pdfText = await extractTextFromBuffer({
      mimetype: 'application/pdf',
      originalname: 'sample.pdf',
      buffer: minimalPdf,
    });
    expect(pdfText).toContain('Hello Mindora PDF');
  });
});
