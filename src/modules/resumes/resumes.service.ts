import { z } from 'zod';
import { prisma } from '../../db/prisma';
import { AppError } from '../../errors/AppError';
import { aiService } from '../../services/ai/ai.service';
import { buildPaginationMeta, getPaginationParams } from '../../utils/pagination';

const resumeAnalysisSchema = z.object({
  atsScore: z.number().int().min(0).max(100),
  summary: z.string(),
  detectedSkills: z.array(z.string()),
  strengths: z.array(z.string()),
  improvementAreas: z.array(z.string()),
  bulletRewriteSuggestions: z.array(z.string()),
});

const jobMatchOutputSchema = z.object({
  matchScore: z.number().int().min(0).max(100),
  strengths: z.array(z.string()),
  missingSkills: z.array(z.string()),
  recommendations: z.array(z.string()),
  tailoredSummary: z.string(),
});

export const resumesService = {
  async list(userId: string, page = 1, limit = 20) {
    const pagination = getPaginationParams(page, limit);
    const [items, total] = await Promise.all([
      prisma.resume.findMany({
        where: { userId },
        skip: pagination.skip,
        take: pagination.take,
        orderBy: { updatedAt: 'desc' },
        include: { _count: { select: { jobMatches: true } } },
      }),
      prisma.resume.count({ where: { userId } }),
    ]);

    return {
      items,
      meta: buildPaginationMeta(total, pagination.page, pagination.limit),
    };
  },

  async getById(userId: string, resumeId: string) {
    const resume = await prisma.resume.findFirst({
      where: { id: resumeId, userId },
      include: { jobMatches: { orderBy: { createdAt: 'desc' } } },
    });
    if (!resume) {
      throw AppError.notFound('Resume not found');
    }
    return resume;
  },

  async create(
    userId: string,
    data: { title: string; rawText: string; fileName?: string; mimeType?: string }
  ) {
    return prisma.resume.create({
      data: {
        userId,
        title: data.title,
        rawText: data.rawText,
        fileName: data.fileName,
        mimeType: data.mimeType,
      },
    });
  },

  async remove(userId: string, resumeId: string) {
    const existing = await prisma.resume.findFirst({ where: { id: resumeId, userId } });
    if (!existing) {
      throw AppError.notFound('Resume not found');
    }
    await prisma.resume.delete({ where: { id: resumeId } });
    return { deleted: true, id: resumeId };
  },

  async analyze(userId: string, resumeId: string) {
    const resume = await prisma.resume.findFirst({ where: { id: resumeId, userId } });
    if (!resume) {
      throw AppError.notFound('Resume not found');
    }

    const { data: analysis } = await aiService.generateStructuredJson(
      userId,
      'resume_analysis',
      {
        messages: [
          {
            role: 'system',
            content:
              'You are an expert ATS and career coach. Return JSON with atsScore (0-100), summary, detectedSkills, strengths, improvementAreas, bulletRewriteSuggestions.',
          },
          { role: 'user', content: resume.rawText.slice(0, 12000) },
        ],
      },
      resumeAnalysisSchema,
      () => {
        const wordCount = resume.rawText.split(/\s+/).length;
        const score = Math.min(92, Math.max(58, Math.round(55 + Math.min(wordCount, 400) / 12)));
        return {
          atsScore: score,
          summary: `Resume "${resume.title}" analyzed (${wordCount} words).`,
          detectedSkills: ['TypeScript', 'Node.js', 'PostgreSQL', 'REST APIs'],
          strengths: ['Clear structure', 'Relevant technical keywords'],
          improvementAreas: ['Quantify impact with metrics', 'Highlight system architecture outcomes'],
          bulletRewriteSuggestions: [
            'Led backend API optimization, reducing p95 latency by 35% across core endpoints.',
          ],
        };
      }
    );

    const updated = await prisma.resume.update({
      where: { id: resumeId },
      data: {
        atsScore: analysis.atsScore,
        analysis,
        parsedData: { detectedSkills: analysis.detectedSkills },
      },
    });

    return updated;
  },

  async matchJob(
    userId: string,
    resumeId: string,
    input: { jobTitle: string; company?: string; jobDescription: string }
  ) {
    const resume = await prisma.resume.findFirst({ where: { id: resumeId, userId } });
    if (!resume) {
      throw AppError.notFound('Resume not found');
    }

    const { data: matchResult } = await aiService.generateStructuredJson(
      userId,
      'job_matching',
      {
        messages: [
          {
            role: 'system',
            content:
              'Compare the resume against the job description. Return JSON with matchScore (0-100), strengths (string[]), missingSkills (string[]), recommendations (string[]), tailoredSummary (string).',
          },
          {
            role: 'user',
            content: `Job: ${input.jobTitle} at ${input.company ?? 'Target Company'}\nJD:\n${input.jobDescription.slice(0, 6000)}\n\nResume:\n${resume.rawText.slice(0, 6000)}`,
          },
        ],
      },
      jobMatchOutputSchema,
      () => {
        const resumeWords = new Set(resume.rawText.toLowerCase().split(/\W+/).filter((w) => w.length > 3));
        const jdWords = input.jobDescription
          .toLowerCase()
          .split(/\W+/)
          .filter((w) => w.length > 4);
        const uniqueJd = Array.from(new Set(jdWords)).slice(0, 30);
        const overlap = uniqueJd.filter((w) => resumeWords.has(w));
        const missing = uniqueJd.filter((w) => !resumeWords.has(w)).slice(0, 5);
        const score = uniqueJd.length > 0 ? Math.min(95, Math.max(40, Math.round((overlap.length / uniqueJd.length) * 100) + 25)) : 70;

        return {
          matchScore: score,
          strengths: overlap.slice(0, 5).map((s) => `Demonstrated experience with ${s}`),
          missingSkills: missing,
          recommendations: [
            `Tailor your summary for ${input.jobTitle}.`,
            'Mirror key terminology from the job description in your experience bullets.',
          ],
          tailoredSummary: `Results-driven candidate aligned with ${input.jobTitle} requirements.`,
        };
      }
    );

    return prisma.jobMatch.create({
      data: {
        userId,
        resumeId,
        jobTitle: input.jobTitle,
        company: input.company,
        jobDescription: input.jobDescription,
        matchScore: matchResult.matchScore,
        missingSkills: matchResult.missingSkills,
        strengths: matchResult.strengths,
        recommendations: {
          recommendations: matchResult.recommendations,
          tailoredSummary: matchResult.tailoredSummary,
        },
      },
    });
  },
};
