
import { prisma } from '../../db/prisma';

const toTask = (task: {
  id: string;
  title: string;
  description: string | null;
  status: 'TODO' | 'IN_PROGRESS' | 'DONE' | 'CANCELLED';
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  dueDate: Date | null;
  projectId: string | null;
  estimatedMinutes: number | null;
  tags: string[];
  createdAt: Date;
  project: { name: string } | null;
}) => ({
  id: task.id,
  title: task.title,
  description: task.description ?? undefined,
  status: task.status.toLowerCase() as 'todo' | 'in_progress' | 'done',
  priority: task.priority.toLowerCase(),
  dueDate: task.dueDate?.toISOString() ?? null,
  projectId: task.projectId,
  projectName: task.project?.name ?? null,
  estimatedMinutes: task.estimatedMinutes ?? undefined,
  tags: task.tags,
  createdAt: task.createdAt.toISOString(),
});

export const dashboardService = {
  async getSummary(userId: string) {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const [
      user,
      completedToday,
      pendingTasks,
      upcomingTasks,
      goals,
      recentTasks,
      recentProjects,
      recentDocuments,
      aiUsage,
    ] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: { dailyFocusTargetHours: true },
      }),

      prisma.task.count({
        where: {
          userId,
          status: 'DONE',
          completedAt: { gte: startOfDay },
        },
      }),

      prisma.task.count({
        where: {
          userId,
          status: { in: ['TODO', 'IN_PROGRESS'] },
        },
      }),

      prisma.task.findMany({
        where: {
          userId,
          status: { in: ['TODO', 'IN_PROGRESS'] },
          dueDate: { not: null },
        },
        orderBy: [{ dueDate: 'asc' }],
        take: 5,
        include: {
          project: { select: { name: true } },
        },
      }),

      prisma.goal.findMany({
        where: {
          userId,
          status: { in: ['NOT_STARTED', 'IN_PROGRESS'] },
        },
        orderBy: [{ targetDate: 'asc' }, { createdAt: 'desc' }],
        take: 5,
        include: {
          milestones: {
            orderBy: { orderIndex: 'asc' },
            select: {
              id: true,
              title: true,
              isCompleted: true,
            },
          },
        },
      }),

      prisma.task.findMany({
        where: { userId },
        orderBy: { updatedAt: 'desc' },
        take: 5,
        select: {
          id: true,
          title: true,
          status: true,
          updatedAt: true,
        },
      }),

      prisma.project.findMany({
        where: { userId },
        orderBy: { updatedAt: 'desc' },
        take: 3,
        select: {
          id: true,
          name: true,
          updatedAt: true,
        },
      }),

      prisma.document.findMany({
        where: { userId, status: 'READY' },
        orderBy: { updatedAt: 'desc' },
        take: 3,
        select: {
          id: true,
          title: true,
          updatedAt: true,
        },
      }),

      prisma.aiUsageLog.aggregate({
        where: {
          userId,
          createdAt: { gte: startOfDay },
          success: true,
        },
        _count: { _all: true },
      }),
    ]);

    const activeGoals = goals.map((goal) => ({
      id: goal.id,
      title: goal.title,
      category:
        goal.category === 'PERSONAL'
          ? 'productivity'
          : goal.category.toLowerCase(),
      progress: goal.progress,
      targetDate:
        goal.targetDate?.toISOString() ?? goal.createdAt.toISOString(),
      milestones: goal.milestones.map((milestone) => ({
        id: milestone.id,
        title: milestone.title,
        completed: milestone.isCompleted,
      })),
    }));

    const activities = [
      ...recentTasks.map((task) => ({
        id: `task-${task.id}`,
        type: 'task' as const,
        title: task.title,
        description: `Task status: ${task.status.toLowerCase()}`,
        timestamp: task.updatedAt.toISOString(),
      })),
      ...recentProjects.map((project) => ({
        id: `project-${project.id}`,
        type: 'workflow' as const,
        title: project.name,
        description: 'Project updated',
        timestamp: project.updatedAt.toISOString(),
      })),
      ...recentDocuments.map((document) => ({
        id: `document-${document.id}`,
        type: 'document' as const,
        title: document.title,
        description: 'Document available in your library',
        timestamp: document.updatedAt.toISOString(),
      })),
    ]
      .sort(
        (a, b) =>
          new Date(b.timestamp).getTime() -
          new Date(a.timestamp).getTime(),
      )
      .slice(0, 8);

    return {
      focusHoursToday: 0,
      focusHoursGoal: user?.dailyFocusTargetHours ?? 4,
      tasksCompletedToday: completedToday,
      tasksPending: pendingTasks,
      activeGoalsCount: goals.length,
      studyStreakDays: 0,

      aiBriefing: {
        headline:
          pendingTasks > 0
            ? 'Make progress on your pending tasks'
            : 'You are ready to plan your next step',
        summary:
          `You have ${pendingTasks} pending task(s) and ` +
          `${goals.length} active goal(s).`,
        topPriorities: upcomingTasks
          .slice(0, 3)
          .map((task) => task.title),
        generatedAt: new Date().toISOString(),
      },

      upcomingTasks: upcomingTasks.map(toTask),
      activeGoals,
      recentActivity: activities,

      aiRequestsToday: aiUsage._count._all,
    };
  },
};
