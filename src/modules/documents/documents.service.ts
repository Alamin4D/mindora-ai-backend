import { prisma } from '../../db/prisma';
import { AppError } from '../../errors/AppError';
import { sanitizeFilename } from '../../middleware/upload';
import { aiService } from '../../services/ai/ai.service';
import { buildPaginationMeta, getPaginationParams } from '../../utils/pagination';
import { chunkText, cosineSimilarity, estimateTokenCount } from '../../utils/vector';

export async function extractTextFromBuffer(
  file: Pick<Express.Multer.File, 'mimetype' | 'originalname' | 'buffer'>
): Promise<string> {
  if (file.mimetype === 'application/pdf' || file.originalname.toLowerCase().endsWith('.pdf')) {
    // Import the core parser directly to skip pdf-parse's index.js self-test when bundled/tested
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const pdfParse = require('pdf-parse/lib/pdf-parse.js') as typeof import('pdf-parse');
    const parsed = await pdfParse(file.buffer);
    return parsed.text ?? '';
  }
  return file.buffer.toString('utf8');
}

export const documentsService = {
  async list(userId: string, page = 1, limit = 20) {
    const pagination = getPaginationParams(page, limit);
    const [items, total] = await Promise.all([
      prisma.document.findMany({
        where: { userId },
        skip: pagination.skip,
        take: pagination.take,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          title: true,
          fileName: true,
          mimeType: true,
          fileSize: true,
          status: true,
          chunkCount: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      prisma.document.count({ where: { userId } }),
    ]);

    return {
      items,
      meta: buildPaginationMeta(total, pagination.page, pagination.limit),
    };
  },

  async getById(userId: string, documentId: string) {
    const doc = await prisma.document.findFirst({
      where: { id: documentId, userId },
      include: {
        chunks: {
          orderBy: { chunkIndex: 'asc' },
          select: { id: true, chunkIndex: true, content: true, tokenCount: true, metadata: true },
        },
      },
    });
    if (!doc) {
      throw AppError.notFound('Document not found');
    }
    return doc;
  },

  async ingestFile(userId: string, file: Express.Multer.File, title?: string) {
    const rawText = (await extractTextFromBuffer(file)).trim();
    if (!rawText || rawText.length < 10) {
      throw AppError.badRequest('Could not extract meaningful text from the uploaded file');
    }

    const safeName = sanitizeFilename(file.originalname);
    return this.ingestText(userId, {
      title: title?.trim() || safeName,
      content: rawText,
      fileName: safeName,
      mimeType: file.mimetype,
      fileSize: file.size,
    });
  },

  async ingestText(
    userId: string,
    input: {
      title: string;
      content: string;
      fileName?: string;
      mimeType?: string;
      fileSize?: number;
    }
  ) {
    const chunks = chunkText(input.content, 800, 120);
    if (chunks.length === 0) {
      throw AppError.badRequest('Document contains no indexable text');
    }

    const doc = await prisma.document.create({
      data: {
        userId,
        title: input.title,
        fileName: input.fileName ?? `${input.title.toLowerCase().replace(/\s+/g, '-')}.txt`,
        mimeType: input.mimeType ?? 'text/plain',
        fileSize: input.fileSize ?? Buffer.byteLength(input.content, 'utf8'),
        rawText: input.content,
        status: 'PROCESSING',
      },
    });

    try {
      const embeddings = await aiService.embed(userId, 'document_embedding', chunks);

      await prisma.documentChunk.createMany({
        data: chunks.map((content, idx) => ({
          documentId: doc.id,
          userId,
          chunkIndex: idx,
          content,
          tokenCount: estimateTokenCount(content),
          embedding: embeddings[idx] ?? [],
          metadata: { title: doc.title, chunkIndex: idx },
        })),
      });

      return await prisma.document.update({
        where: { id: doc.id },
        data: { status: 'READY', chunkCount: chunks.length },
      });
    } catch (error) {
      await prisma.document.update({
        where: { id: doc.id },
        data: { status: 'FAILED' },
      });
      throw error;
    }
  },

  async remove(userId: string, documentId: string) {
    const existing = await prisma.document.findFirst({ where: { id: documentId, userId } });
    if (!existing) {
      throw AppError.notFound('Document not found');
    }
    await prisma.document.delete({ where: { id: documentId } });
    return { deleted: true, id: documentId };
  },

  async queryRag(
    userId: string,
    input: { question: string; documentIds?: string[]; topK: number }
  ) {
    const [questionEmbedding] = await aiService.embed(userId, 'rag_query_embed', [input.question]);

    const chunks = await prisma.documentChunk.findMany({
      where: {
        userId,
        ...(input.documentIds && input.documentIds.length > 0
          ? { documentId: { in: input.documentIds } }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
      include: {
        document: { select: { id: true, title: true, fileName: true } },
      },
    });

    if (chunks.length === 0) {
      throw AppError.notFound('No indexed document chunks found for your query');
    }

    const ranked = chunks
      .map((chunk) => ({
        chunk,
        similarity: cosineSimilarity(questionEmbedding, chunk.embedding),
      }))
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, input.topK);

    const contextBlock = ranked
      .map(
        (r, i) =>
          `[Source ${i + 1}: ${r.chunk.document.title} (chunk #${r.chunk.chunkIndex})]\n${r.chunk.content}`
      )
      .join('\n\n---\n\n');

    const aiResponse = await aiService.chat(userId, 'rag_qa', {
      messages: [
        {
          role: 'system',
          content:
            'Answer the user question strictly using the provided document sources. Cite sources inline as [Source N]. If the answer is not in the sources, state that clearly.',
        },
        {
          role: 'user',
          content: `Sources:\n${contextBlock}\n\nQuestion: ${input.question}`,
        },
      ],
    });

    const citations = ranked.map((r, i) => ({
      sourceNumber: i + 1,
      documentId: r.chunk.document.id,
      documentTitle: r.chunk.document.title,
      fileName: r.chunk.document.fileName,
      chunkId: r.chunk.id,
      chunkIndex: r.chunk.chunkIndex,
      similarity: Number(r.similarity.toFixed(4)),
      excerpt: r.chunk.content.slice(0, 240),
    }));

    return {
      answer: aiResponse.text,
      citations,
      provider: aiResponse.provider,
      model: aiResponse.model,
    };
  },
};
