import { z } from 'zod';
import { prisma } from '../../db/prisma';
import { AppError } from '../../errors/AppError';
import { InterviewDifficulty } from '../../generated/prisma/enums';
import { aiService } from '../../services/ai/ai.service';
import { buildPaginationMeta, getPaginationParams } from '../../utils/pagination';

const questionSchema = z.object({
  question: z.string(),
  expectedTopics: z.array(z.string()).optional(),
});

const evaluationSchema = z.object({
  score: z.number().int().min(0).max(100),
  strengths: z.array(z.string()),
  improvements: z.array(z.string()),
  sampleStrongAnswer: z.string(),
  nextQuestion: z.string().optional(),
});

export const interviewsService = {
  async list(userId: string, page = 1, limit = 20) {
    const pagination = getPaginationParams(page, limit);
    const [items, total] = await Promise.all([
      prisma.interviewSession.findMany({
        where: { userId },
        skip: pagination.skip,
        take: pagination.take,
        orderBy: { createdAt: 'desc' },
        include: { _count: { select: { turns: true } } },
      }),
      prisma.interviewSession.count({ where: { userId } }),
    ]);

    return {
      items,
      meta: buildPaginationMeta(total, pagination.page, pagination.limit),
    };
  },

  async getById(userId: string, sessionId: string) {
    const session = await prisma.interviewSession.findFirst({
      where: { id: sessionId, userId },
      include: { turns: { orderBy: { questionIndex: 'asc' } } },
    });
    if (!session) {
      throw AppError.notFound('Interview session not found');
    }
    return session;
  },

  async start(
    userId: string,
    input: {
      jobRole: string;
      company?: string;
      difficulty: InterviewDifficulty;
      focusAreas: string[];
    }
  ) {
    const { data: q } = await aiService.generateStructuredJson(
      userId,
      'mock_interview_start',
      {
        messages: [
          {
            role: 'system',
            content:
              'You are an experienced technical and behavioral interviewer. Return JSON with "question" (string) and optional "expectedTopics" (string[]).',
          },
          {
            role: 'user',
            content: `Generate the opening interview question for a ${input.difficulty} ${input.jobRole}${input.company ? ` at ${input.company}` : ''}. Focus areas: ${input.focusAreas.join(', ') || 'General engineering & problem solving'}.`,
          },
        ],
      },
      questionSchema,
      () => ({
        question: `Tell me about a challenging ${input.focusAreas[0] ?? input.jobRole} problem you solved recently, including the trade-offs you considered.`,
        expectedTopics: ['Problem framing', 'Trade-offs', 'Measurable outcome'],
      })
    );

    return prisma.interviewSession.create({
      data: {
        userId,
        jobRole: input.jobRole,
        company: input.company,
        difficulty: input.difficulty,
        focusAreas: input.focusAreas,
        status: 'IN_PROGRESS',
        turns: {
          create: {
            questionIndex: 1,
            question: q.question,
          },
        },
      },
      include: { turns: { orderBy: { questionIndex: 'asc' } } },
    });
  },

  async submitAnswer(
    userId: string,
    sessionId: string,
    input: { turnId?: string; answer: string; totalQuestions: number }
  ) {
    const session = await prisma.interviewSession.findFirst({
      where: { id: sessionId, userId },
      include: { turns: { orderBy: { questionIndex: 'asc' } } },
    });

    if (!session) {
      throw AppError.notFound('Interview session not found');
    }
    if (session.status === 'COMPLETED') {
      throw AppError.badRequest('Interview session is already completed');
    }

    const currentTurn = input.turnId
      ? session.turns.find((t) => t.id === input.turnId)
      : session.turns.find((t) => !t.userAnswer) ?? session.turns[session.turns.length - 1];

    if (!currentTurn) {
      throw AppError.badRequest('No active question turn found');
    }

    const shouldGenerateNext = currentTurn.questionIndex < input.totalQuestions;

    const { data: evaluation } = await aiService.generateStructuredJson(
      userId,
      'mock_interview_evaluate',
      {
        messages: [
          {
            role: 'system',
            content:
              'Evaluate the interview answer. Return JSON: { score (0-100), strengths (string[]), improvements (string[]), sampleStrongAnswer (string), nextQuestion (string, if more questions remain) }.',
          },
          {
            role: 'user',
            content: `Role: ${session.difficulty} ${session.jobRole}\nQuestion #${currentTurn.questionIndex}: ${currentTurn.question}\nCandidate Answer: ${input.answer}\nNeed next question: ${shouldGenerateNext}`,
          },
        ],
      },
      evaluationSchema,
      () => {
        const wordCount = input.answer.trim().split(/\s+/).length;
        const score = Math.min(94, Math.max(60, 55 + Math.min(wordCount, 80) * 0.45));
        return {
          score: Math.round(score),
          strengths: ['Clear communication', 'Relevant context provided'],
          improvements: ['Include concrete metrics or latency/scale numbers', 'Discuss edge cases'],
          sampleStrongAnswer:
            'In that project, I benchmarked the bottleneck, evaluated two architectural options, and shipped the solution with a 40% reliability improvement.',
          ...(shouldGenerateNext
            ? {
                nextQuestion: `Follow-up #${currentTurn.questionIndex + 1}: How would you design and scale a core component for a ${session.jobRole} role under high load?`,
              }
            : {}),
        };
      }
    );

    await prisma.interviewTurn.update({
      where: { id: currentTurn.id },
      data: {
        userAnswer: input.answer,
        score: evaluation.score,
        aiFeedback: {
          strengths: evaluation.strengths,
          improvements: evaluation.improvements,
          sampleStrongAnswer: evaluation.sampleStrongAnswer,
        },
      },
    });

    if (shouldGenerateNext && evaluation.nextQuestion) {
      await prisma.interviewTurn.create({
        data: {
          sessionId,
          questionIndex: currentTurn.questionIndex + 1,
          question: evaluation.nextQuestion,
        },
      });
    } else {
      const updatedTurns = await prisma.interviewTurn.findMany({
        where: { sessionId, score: { not: null } },
      });
      const avgScore =
        updatedTurns.length > 0
          ? Math.round(updatedTurns.reduce((s, t) => s + (t.score ?? 0), 0) / updatedTurns.length)
          : evaluation.score;

      await prisma.interviewSession.update({
        where: { id: sessionId },
        data: {
          status: 'COMPLETED',
          overallScore: avgScore,
          overallFeedback: {
            summary: `Completed ${updatedTurns.length} questions with an average score of ${avgScore}/100.`,
            topStrengths: evaluation.strengths,
            priorityImprovements: evaluation.improvements,
          },
        },
      });
    }

    return this.getById(userId, sessionId);
  },

  async complete(userId: string, sessionId: string) {
    const session = await prisma.interviewSession.findFirst({
      where: { id: sessionId, userId },
      include: { turns: true },
    });
    if (!session) {
      throw AppError.notFound('Interview session not found');
    }

    const scoredTurns = session.turns.filter((t) => typeof t.score === 'number');
    const overallScore =
      scoredTurns.length > 0
        ? Math.round(scoredTurns.reduce((s, t) => s + (t.score ?? 0), 0) / scoredTurns.length)
        : 0;

    return prisma.interviewSession.update({
      where: { id: sessionId },
      data: {
        status: 'COMPLETED',
        overallScore,
        overallFeedback: {
          summary: `Session completed manually (${scoredTurns.length} answered questions).`,
        },
      },
      include: { turns: { orderBy: { questionIndex: 'asc' } } },
    });
  },
};
