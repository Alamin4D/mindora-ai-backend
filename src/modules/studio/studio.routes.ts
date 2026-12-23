import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../../db/prisma';
import { ContentType } from '../../generated/prisma/enums';
import { authenticate } from '../../middleware/auth';
import { aiRateLimiter } from '../../middleware/rateLimiter';
import { requireUser, validate } from '../../middleware/validate';
import { aiService } from '../../services/ai/ai.service';
import { asyncHandler } from '../../utils/asyncHandler';

const router = Router();
router.use(authenticate);

const generateStudioSchema = z.object({
  template: z.enum(['cover_letter', 'linkedin_post', 'executive_summary', 'study_guide', 'project_brief']),
  topic: z.string().min(3, 'Topic is required').max(2000).trim(),
  tone: z.enum(['professional', 'persuasive', 'concise', 'creative']).default('professional'),
  length: z.enum(['short', 'medium', 'long']).default('medium'),
  context: z.string().max(5000).trim().optional(),
});

function mapTemplateToEnum(template: string): ContentType {
  switch (template) {
    case 'cover_letter':
      return 'COVER_LETTER';
    case 'linkedin_post':
      return 'LINKEDIN_POST';
    case 'executive_summary':
      return 'SUMMARY';
    case 'study_guide':
      return 'STUDY_NOTES';
    default:
      return 'OTHER';
  }
}

function toFrontendGenerated(item: {
  id: string;
  contentType: ContentType;
  title: string;
  output: string;
  metadata: unknown;
  createdAt: Date;
}) {
  const meta = (item.metadata as Record<string, unknown>) ?? {};
  const template =
    typeof meta.template === 'string'
      ? meta.template
      : item.contentType.toLowerCase();
  const wordCount = item.output.trim().split(/\s+/).filter(Boolean).length;

  return {
    id: item.id,
    template,
    title: item.title,
    content: item.output,
    wordCount,
    createdAt: item.createdAt.toISOString(),
  };
}

router.get(
  '/history',
  asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const items = await prisma.generatedContent.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    res.status(200).json(items.map(toFrontendGenerated));
  })
);

router.post(
  '/generate',
  aiRateLimiter,
  validate({ body: generateStudioSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const user = requireUser(req);
    const { template, topic, tone, length, context } = req.body;

    const response = await aiService.chat(user.id, `studio_${template}`, {
      messages: [
        {
          role: 'system',
          content: `You are Mindora AI Content Studio. Write a ${length} ${template.replace('_', ' ')} in a ${tone} tone.`,
        },
        {
          role: 'user',
          content: `Topic: ${topic}${context ? `\n\nAdditional Context:\n${context}` : ''}`,
        },
      ],
    });

    const created = await prisma.generatedContent.create({
      data: {
        userId: user.id,
        contentType: mapTemplateToEnum(template),
        title: topic.slice(0, 120),
        prompt: topic,
        output: response.text,
        metadata: {
          template,
          tone,
          length,
          provider: response.provider,
          model: response.model,
        },
      },
    });

    res.status(201).json(toFrontendGenerated(created));
  })
);

export const studioRoutes = router;
