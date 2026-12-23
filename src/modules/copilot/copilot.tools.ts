import { z } from 'zod';
import { AppError } from '../../errors/AppError';
import { goalsService } from '../goals/goals.service';
import { projectsService } from '../projects/projects.service';
import { tasksService } from '../tasks/tasks.service';

export const copilotToolSchemas = {
  create_task: z.object({
    title: z.string().min(1).max(200).trim(),
    description: z.string().max(3000).trim().optional(),
    priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('MEDIUM'),
    projectId: z.string().uuid().optional(),
    goalId: z.string().uuid().optional(),
    dueDate: z.coerce.date().optional(),
  }),
  update_task_status: z.object({
    taskId: z.string().uuid(),
    status: z.enum(['TODO', 'IN_PROGRESS', 'DONE', 'CANCELLED']),
  }),
  create_goal: z.object({
    title: z.string().min(1).max(180).trim(),
    description: z.string().max(3000).trim().optional(),
    category: z.enum(['CAREER', 'LEARNING', 'PRODUCTIVITY', 'PERSONAL']).default('CAREER'),
    targetDate: z.coerce.date().optional(),
  }),
  create_project: z.object({
    name: z.string().min(1).max(140).trim(),
    description: z.string().max(2000).trim().optional(),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  }),
} as const;

export type CopilotToolName = keyof typeof copilotToolSchemas;

export interface ExecutedToolResult {
  tool: CopilotToolName;
  validatedArgs: unknown;
  result: unknown;
}

export async function executeValidatedCopilotTool(
  userId: string,
  toolName: string,
  rawArgs: unknown
): Promise<ExecutedToolResult> {
  if (!(toolName in copilotToolSchemas)) {
    throw AppError.badRequest(`Unsupported copilot tool: ${toolName}`, undefined, 'INVALID_COPILOT_TOOL');
  }

  const typedTool = toolName as CopilotToolName;
  const schema = copilotToolSchemas[typedTool];
  const parsed = schema.safeParse(rawArgs);

  if (!parsed.success) {
    throw AppError.badRequest(
      `Invalid arguments for tool ${typedTool}`,
      parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      'INVALID_TOOL_ARGUMENTS'
    );
  }

  switch (typedTool) {
    case 'create_task': {
      const args = parsed.data as z.infer<typeof copilotToolSchemas.create_task>;
      const result = await tasksService.create(userId, args);
      return { tool: typedTool, validatedArgs: args, result };
    }
    case 'update_task_status': {
      const args = parsed.data as z.infer<typeof copilotToolSchemas.update_task_status>;
      const result = await tasksService.update(userId, args.taskId, { status: args.status });
      return { tool: typedTool, validatedArgs: args, result };
    }
    case 'create_goal': {
      const args = parsed.data as z.infer<typeof copilotToolSchemas.create_goal>;
      const result = await goalsService.create(userId, args);
      return { tool: typedTool, validatedArgs: args, result };
    }
    case 'create_project': {
      const args = parsed.data as z.infer<typeof copilotToolSchemas.create_project>;
      const result = await projectsService.create(userId, args);
      return { tool: typedTool, validatedArgs: args, result };
    }
  }
}
