import { prisma } from '../../db/prisma';
import { AppError } from '../../errors/AppError';
import { ContentType } from '../../generated/prisma/enums';
import { aiService } from '../../services/ai/ai.service';
import { buildPaginationMeta, getPaginationParams } from '../../utils/pagination';

export const contentService = {
  async list(userId: string, query: { page?: number; limit?: number; contentType?: ContentType }) {
    const pagination = getPaginationParams(query.page, query.limit);
    const where = {
      userId,
      ...(query.contentType ? { contentType: query.contentType } : {}),
    };

    const [items, total] = await Promise.all([
      prisma.generatedContent.findMany({
        where,
        skip: pagination.skip,
        take: pagination.take,
        orderBy: { createdAt: 'desc' },
      }),
      prisma.generatedContent.count({ where }),
    ]);

    return {
      items,
      meta: buildPaginationMeta(total, pagination.page, pagination.limit),
    };
  },

  async generate(
    userId: string,
    input: { contentType: ContentType; title: string; prompt: string; tone: string }
  ) {
    const response = await aiService.chat(userId, `content_${input.contentType.toLowerCase()}`, {
      messages: [
        {
          role: 'system',
          content: `You are Mindora AI Content Studio. Generate high-quality ${input.contentType} content in a ${input.tone} tone.`,
        },
        { role: 'user', content: input.prompt },
      ],
    });

    return prisma.generatedContent.create({
      data: {
        userId,
        contentType: input.contentType,
        title: input.title,
        prompt: input.prompt,
        output: response.text,
        metadata: {
          tone: input.tone,
          provider: response.provider,
          model: response.model,
        },
      },
    });
  },

  async remove(userId: string, contentId: string) {
    const existing = await prisma.generatedContent.findFirst({ where: { id: contentId, userId } });
    if (!existing) {
      throw AppError.notFound('Generated content not found');
    }
    await prisma.generatedContent.delete({ where: { id: contentId } });
    return { deleted: true, id: contentId };
  },
};
