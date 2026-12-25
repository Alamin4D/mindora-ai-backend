import { Request, Response } from 'express';
import { prisma } from '../../db/prisma';
import { AppError } from '../../errors/AppError';
import { requireUser } from '../../middleware/validate';
import { aiService } from '../../services/ai/ai.service';
import { asyncHandler } from '../../utils/asyncHandler';
import { cosineSimilarity } from '../../utils/vector';
import { documentsService } from './documents.service';

function mapMimeToFileType(mimeType: string, fileName: string): 'pdf' | 'markdown' | 'docx' | 'note' {
  const lower = fileName.toLowerCase();
  if (mimeType === 'application/pdf' || lower.endsWith('.pdf')) return 'pdf';
  if (lower.endsWith('.md') || mimeType === 'text/markdown') return 'markdown';
  if (lower.endsWith('.docx')) return 'docx';
  return 'note';
}

function toFrontendDocument(doc: {
  id: string;
  title: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  rawText?: string;
  createdAt: Date;
}) {
  return {
    id: doc.id,
    title: doc.title,
    fileType: mapMimeToFileType(doc.mimeType, doc.fileName),
    sizeBytes: doc.fileSize,
    tags: [] as string[],
    summary: doc.rawText ? doc.rawText.slice(0, 180) : undefined,
    uploadedAt: doc.createdAt.toISOString(),
  };
}

export const documentsController = {
  list: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const docs = await prisma.document.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    res.status(200).json(docs.map(toFrontendDocument));
  }),

  getById: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const doc = await documentsService.getById(user.id, String(req.params.id));
    res.status(200).json(toFrontendDocument(doc));
  }),

  uploadFile: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    if (!req.file) {
      throw AppError.badRequest('File is required (field name: "file")');
    }
    const doc = await documentsService.ingestFile(user.id, req.file, req.body?.title);
    res.status(201).json(toFrontendDocument(doc));
  }),

  ingestText: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const mimeType = req.body.fileType === 'markdown' ? 'text/markdown' : 'text/plain';
    const doc = await documentsService.ingestText(user.id, {
      ...req.body,
      mimeType,
    });
    res.status(201).json(toFrontendDocument(doc));
  }),

  remove: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    await documentsService.remove(user.id, String(req.params.id));
    res.status(204).send();
  }),

  search: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const q = String(req.query.q ?? '').trim();
    const chunks = await prisma.documentChunk.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 500,
      include: { document: { select: { id: true, title: true, createdAt: true } } },
    });

    if (chunks.length === 0) {
      res.status(200).json([]);
      return;
    }

    const [queryEmbedding] = await aiService.embed(user.id, 'document_search', [q]);
    const results = chunks
      .map((chunk) => ({
        documentId: chunk.document.id,
        title: chunk.document.title,
        snippet: chunk.content.slice(0, 260),
        relevanceScore: Number(Math.max(0, cosineSimilarity(queryEmbedding, chunk.embedding)).toFixed(4)),
        matchedAt: chunk.document.createdAt.toISOString(),
      }))
      .sort((a, b) => b.relevanceScore - a.relevanceScore)
      .slice(0, 10);

    res.status(200).json(results);
  }),

  queryRag: asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const result = await documentsService.queryRag(user.id, req.body);
    res.status(200).json(result);
  }),
};
