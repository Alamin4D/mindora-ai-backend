import { Request, Response } from 'express';
import { prisma } from '../../db/prisma';
import { AppError } from '../../errors/AppError';
import { aiService } from '../../services/ai/ai.service';
import { AiMessage } from '../../services/ai/types';
import { executeValidatedCopilotTool, ExecutedToolResult } from './copilot.tools';

async function buildCopilotContext(
  userId: string,
  mode = 'general',
  contextDocumentIds?: string[]
): Promise<string> {
  const [user, openTasks, activeGoals, docChunks] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        fullName: true,
        roleTitle: true,
        targetRole: true,
        careerStage: true,
        copilotTone: true,
        dailyFocusTargetHours: true,
        skills: true,
      },
    }),
    prisma.task.findMany({
      where: { userId, status: { in: ['TODO', 'IN_PROGRESS'] } },
      take: 8,
      orderBy: { createdAt: 'desc' },
      select: { id: true, title: true, status: true, priority: true, dueDate: true },
    }),
    prisma.goal.findMany({
      where: { userId, status: { in: ['NOT_STARTED', 'IN_PROGRESS'] } },
      take: 5,
      orderBy: { updatedAt: 'desc' },
      select: { id: true, title: true, progress: true, category: true },
    }),
    contextDocumentIds && contextDocumentIds.length > 0
      ? prisma.documentChunk.findMany({
          where: { userId, documentId: { in: contextDocumentIds } },
          take: 6,
          orderBy: { chunkIndex: 'asc' },
          include: { document: { select: { title: true } } },
        })
      : Promise.resolve([]),
  ]);

  const parts = [
    `You are Mindora AI Copilot operating in "${mode}" mode.`,
    `Preferred communication tone: ${user?.copilotTone ?? 'concise'}.`,
    `User: ${JSON.stringify(user ?? {})}`,
    `Open Tasks: ${JSON.stringify(openTasks)}`,
    `Active Goals: ${JSON.stringify(activeGoals)}`,
  ];

  if (docChunks.length > 0) {
    const docText = docChunks
      .map((c) => `[${c.document.title} #${c.chunkIndex}]: ${c.content}`)
      .join('\n');
    parts.push(`Context Documents:\n${docText}`);
  }

  return parts.join('\n');
}

export const copilotService = {
  async listSessions(userId: string) {
    const sessions = await prisma.copilotSession.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      take: 50,
      include: { _count: { select: { messages: true } } },
    });

    return sessions.map((s) => ({
      id: s.id,
      title: s.title,
      mode: 'general' as const,
      updatedAt: s.updatedAt.toISOString(),
      messageCount: s._count.messages,
    }));
  },

  async createSession(userId: string, title?: string) {
    const session = await prisma.copilotSession.create({
      data: {
        userId,
        title: title ?? 'New Copilot Session',
      },
    });
    return {
      id: session.id,
      title: session.title,
      mode: 'general' as const,
      updatedAt: session.updatedAt.toISOString(),
      messageCount: 0,
    };
  },

  async getSessionMessages(userId: string, sessionId: string) {
    const session = await prisma.copilotSession.findFirst({
      where: { id: sessionId, userId },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
          take: 100,
        },
      },
    });
    if (!session) {
      throw AppError.notFound('Copilot session not found');
    }

    return session.messages
      .filter((m) => m.role !== 'TOOL')
      .map((m) => ({
        id: m.id,
        sessionId: m.sessionId,
        role: m.role.toLowerCase() as 'user' | 'assistant' | 'system',
        content: m.content,
        createdAt: m.createdAt.toISOString(),
      }));
  },

  async deleteSession(userId: string, sessionId: string) {
    const existing = await prisma.copilotSession.findFirst({ where: { id: sessionId, userId } });
    if (!existing) {
      throw AppError.notFound('Copilot session not found');
    }
    await prisma.copilotSession.delete({ where: { id: sessionId } });
    return { deleted: true, id: sessionId };
  },

  async executeAction(userId: string, tool: string, args: Record<string, unknown>, sessionId?: string) {
    if (sessionId) {
      const session = await prisma.copilotSession.findFirst({ where: { id: sessionId, userId } });
      if (!session) {
        throw AppError.notFound('Copilot session not found');
      }
    }

    const executed = await executeValidatedCopilotTool(userId, tool, args);

    if (sessionId) {
      await prisma.copilotMessage.create({
        data: {
          sessionId,
          role: 'TOOL',
          content: `Executed ${executed.tool}`,
          toolCalls: [{ tool: executed.tool, args: executed.validatedArgs }] as object[],
          toolResults: [executed.result] as object[],
        },
      });
    }

    return executed;
  },

  async chat(
    userId: string,
    input: {
      sessionId?: string;
      mode?: string;
      message: string;
      contextDocumentIds?: string[];
      proposedAction?: { tool: string; args: Record<string, unknown> };
    }
  ) {
    let sessionId = input.sessionId;
    if (sessionId) {
      const existing = await prisma.copilotSession.findFirst({ where: { id: sessionId, userId } });
      if (!existing) {
        throw AppError.notFound('Copilot session not found');
      }
    } else {
      const created = await prisma.copilotSession.create({
        data: { userId, title: input.message.slice(0, 60) },
      });
      sessionId = created.id;
    }

    let actionResult: ExecutedToolResult | null = null;
    if (input.proposedAction) {
      actionResult = await executeValidatedCopilotTool(
        userId,
        input.proposedAction.tool,
        input.proposedAction.args
      );
    }

    const history = await prisma.copilotMessage.findMany({
      where: { sessionId },
      orderBy: { createdAt: 'desc' },
      take: 12,
    });

    const systemPrompt = await buildCopilotContext(userId, input.mode, input.contextDocumentIds);
    const messages: AiMessage[] = [
      { role: 'system', content: systemPrompt },
      ...history
        .reverse()
        .filter((m) => m.role === 'USER' || m.role === 'ASSISTANT')
        .map((m) => ({
          role: (m.role === 'USER' ? 'user' : 'assistant') as 'user' | 'assistant',
          content: m.content,
        })),
      {
        role: 'user',
        content: actionResult
          ? `${input.message}\n\n[Validated action executed: ${actionResult.tool} -> ${JSON.stringify(actionResult.result)}]`
          : input.message,
      },
    ];

    const aiResponse = await aiService.chat(userId, 'copilot', { messages });

    await prisma.copilotMessage.createMany({
      data: [
        { sessionId, role: 'USER', content: input.message },
        {
          sessionId,
          role: 'ASSISTANT',
          content: aiResponse.text,
          ...(actionResult
            ? {
                toolCalls: [{ tool: actionResult.tool, args: actionResult.validatedArgs }] as object[],
                toolResults: [actionResult.result] as object[],
              }
            : {}),
        },
      ],
    });

    await prisma.copilotSession.update({
      where: { id: sessionId },
      data: { updatedAt: new Date() },
    });

    return {
      sessionId,
      reply: aiResponse.text,
      actionExecuted: actionResult,
      provider: aiResponse.provider,
      model: aiResponse.model,
      usage: aiResponse.usage,
    };
  },

  async streamChat(
    userId: string,
    input: {
      sessionId?: string;
      mode?: string;
      message: string;
      contextDocumentIds?: string[];
    },
    req: Request,
    res: Response
  ): Promise<void> {
    // 1. Verify quota & resolve/create session BEFORE starting SSE headers
    await aiService.assertQuota(userId);

    let sessionId = input.sessionId;
    if (sessionId) {
      const existing = await prisma.copilotSession.findFirst({ where: { id: sessionId, userId } });
      if (!existing) {
        throw AppError.notFound('Copilot session not found');
      }
    } else {
      const created = await prisma.copilotSession.create({
        data: { userId, title: input.message.slice(0, 60) },
      });
      sessionId = created.id;
    }

    const history = await prisma.copilotMessage.findMany({
      where: { sessionId },
      orderBy: { createdAt: 'desc' },
      take: 12,
    });

    const systemPrompt = await buildCopilotContext(userId, input.mode, input.contextDocumentIds);
    const messages: AiMessage[] = [
      { role: 'system', content: systemPrompt },
      ...history
        .reverse()
        .filter((m) => m.role === 'USER' || m.role === 'ASSISTANT')
        .map((m) => ({
          role: (m.role === 'USER' ? 'user' : 'assistant') as 'user' | 'assistant',
          content: m.content,
        })),
      { role: 'user', content: input.message },
    ];

    // 2. Start SSE stream matching frontend apiClient.stream() & StreamChunk
    let clientDisconnected = false;
    const abortController = new AbortController();
    req.on('close', () => {
      clientDisconnected = true;
      abortController.abort();
    });

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    const sendEvent = (chunk: Record<string, unknown>) => {
      if (!clientDisconnected && !res.writableEnded) {
        res.write(`data: ${JSON.stringify(chunk)}\n\n`);
      }
    };

    sendEvent({ type: 'session', sessionId });

    let fullText = '';
    try {
      for await (const chunk of aiService.streamChat(userId, 'copilot_stream', {
        messages,
        signal: abortController.signal,
        timeoutMs: 45000,
      })) {
        if (clientDisconnected) {
          break;
        }
        if (chunk.delta) {
          fullText += chunk.delta;
          sendEvent({ type: 'token', content: chunk.delta });
        }
      }

      if (!clientDisconnected) {
        const assistantContent = fullText.trim();
        const saved = await prisma.$transaction(async (tx) => {
          await tx.copilotMessage.create({
            data: { sessionId, role: 'USER', content: input.message },
          });
          const assistantMsg = await tx.copilotMessage.create({
            data: { sessionId, role: 'ASSISTANT', content: assistantContent },
          });
          await tx.copilotSession.update({
            where: { id: sessionId },
            data: { updatedAt: new Date() },
          });
          return assistantMsg;
        });

        sendEvent({ type: 'done', sessionId, messageId: saved.id });
        if (!res.writableEnded) {
          res.write('data: [DONE]\n\n');
        }
      }
    } catch (error) {
      const safeMessage =
        error instanceof AppError ? error.message : 'Streaming failed due to a provider error.';
      sendEvent({ type: 'error', error: safeMessage });
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  },
};
