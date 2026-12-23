import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../../db/prisma';
import { authenticate } from '../../middleware/auth';
import { aiRateLimiter } from '../../middleware/rateLimiter';
import { requireUser, validate } from '../../middleware/validate';
import { aiService } from '../../services/ai/ai.service';
import { asyncHandler } from '../../utils/asyncHandler';

const router = Router();
router.use(authenticate);

const analyzeResumeSchema = z.object({
  resumeText: z.string().min(30, 'Resume text must be at least 30 characters').max(50000).trim(),
  targetRole: z.string().min(2, 'Target role is required').max(140).trim(),
});

const careerAnalysisOutputSchema = z.object({
  atsScore: z.number().int().min(0).max(100),
  readinessLabel: z.string(),
  strengths: z.array(z.string()),
  gaps: z.array(
    z.object({
      skill: z.string(),
      importance: z.enum(['high', 'medium']),
      recommendation: z.string(),
    })
  ),
  rewrittenBullets: z.array(
    z.object({
      original: z.string(),
      improved: z.string(),
    })
  ),
  roleMatches: z.array(
    z.object({
      title: z.string(),
      matchPercentage: z.number().int().min(0).max(100),
      salaryRange: z.string(),
    })
  ),
  interviewQuestions: z.array(
    z.object({
      question: z.string(),
      focusArea: z.string(),
      tip: z.string(),
    })
  ),
});

router.post(
  '/resume-analysis',
  aiRateLimiter,
  validate({ body: analyzeResumeSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const { resumeText, targetRole } = req.body;

    const { data: analysis } = await aiService.generateStructuredJson(
      user.id,
      'career_resume_analysis',
      {
        messages: [
          {
            role: 'system',
            content:
              'You are an expert career coach & ATS analyzer. Return valid JSON matching: { atsScore (0-100), readinessLabel, strengths (string[]), gaps ([{skill, importance: "high"|"medium", recommendation}]), rewrittenBullets ([{original, improved}]), roleMatches ([{title, matchPercentage, salaryRange}]), interviewQuestions ([{question, focusArea, tip}]) }.',
          },
          {
            role: 'user',
            content: `Target Role: ${targetRole}\n\nResume:\n${resumeText.slice(0, 12000)}`,
          },
        ],
      },
      careerAnalysisOutputSchema,
      () => ({
        atsScore: 76,
        readinessLabel: 'Strong Contender',
        strengths: ['Relevant technical foundation', 'Clear project ownership'],
        gaps: [
          {
            skill: `${targetRole} System Metrics`,
            importance: 'high' as const,
            recommendation: 'Add quantifiable latency, scale, or revenue impact metrics.',
          },
        ],
        rewrittenBullets: [
          {
            original: 'Worked on backend APIs and database queries.',
            improved: 'Architected RESTful Node.js APIs and optimized PostgreSQL queries, improving response latency by 35%.',
          },
        ],
        roleMatches: [
          { title: targetRole, matchPercentage: 82, salaryRange: '$130k - $165k' },
        ],
        interviewQuestions: [
          {
            question: `Describe a high-impact system you built relevant to ${targetRole}.`,
            focusArea: 'Architecture & Impact',
            tip: 'Use STAR format and highlight measurable trade-offs.',
          },
        ],
      })
    );

    const saved = await prisma.resume.create({
      data: {
        userId: user.id,
        title: targetRole,
        rawText: resumeText,
        atsScore: analysis.atsScore,
        analysis,
      },
    });

    res.status(200).json({
      id: saved.id,
      targetRole: saved.title,
      ...analysis,
      analyzedAt: saved.updatedAt.toISOString(),
    });
  })
);

router.get(
  '/resume-analysis/latest',
  asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const latest = await prisma.resume.findFirst({
      where: { userId: user.id, analysis: { not: undefined } },
      orderBy: { updatedAt: 'desc' },
    });

    if (!latest || !latest.analysis) {
      res.status(200).json(null);
      return;
    }

    const analysis = latest.analysis as Record<string, unknown>;
    res.status(200).json({
      id: latest.id,
      targetRole: latest.title,
      atsScore: latest.atsScore ?? 0,
      readinessLabel: (analysis.readinessLabel as string) ?? 'Analyzed',
      strengths: (analysis.strengths as string[]) ?? [],
      gaps: (analysis.gaps as unknown[]) ?? [],
      rewrittenBullets: (analysis.rewrittenBullets as unknown[]) ?? [],
      roleMatches: (analysis.roleMatches as unknown[]) ?? [],
      interviewQuestions: (analysis.interviewQuestions as unknown[]) ?? [],
      analyzedAt: latest.updatedAt.toISOString(),
    });
  })
);

export const careerRoutes = router;
