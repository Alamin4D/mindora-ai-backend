import { prisma } from '../../db/prisma';

export const analyticsService = {
  async getOverview(userId: string, days = 30) {
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const [
      taskStats,
      completedTasksInWindow,
      overdueTasksCount,
      projectsCount,
      goals,
      milestonesTotal,
      milestonesCompleted,
      quizAttempts,
      interviewSessions,
      documentsCount,
      aiUsageAgg,
    ] = await Promise.all([
      prisma.task.groupBy({
        by: ['status'],
        where: { userId },
        _count: { _all: true },
      }),
      prisma.task.count({
        where: { userId, status: 'DONE', completedAt: { gte: since } },
      }),
      prisma.task.count({
        where: {
          userId,
          status: { in: ['TODO', 'IN_PROGRESS'] },
          dueDate: { lt: new Date() },
        },
      }),
      prisma.project.count({ where: { userId, status: 'ACTIVE' } }),
      prisma.goal.findMany({
        where: { userId },
        select: { status: true, progress: true },
      }),
      prisma.milestone.count({ where: { userId } }),
      prisma.milestone.count({ where: { userId, isCompleted: true } }),
      prisma.quizAttempt.findMany({
        where: { userId, completedAt: { gte: since } },
        select: { score: true },
      }),
      prisma.interviewSession.findMany({
        where: { userId, status: 'COMPLETED' },
        select: { overallScore: true },
      }),
      prisma.document.count({ where: { userId, status: 'READY' } }),
      prisma.aiUsageLog.aggregate({
        where: { userId, createdAt: { gte: since }, success: true },
        _count: { _all: true },
        _sum: { totalTokens: true, estimatedCostUsd: true },
      }),
    ]);

    const taskCountsByStatus = taskStats.reduce<Record<string, number>>((acc, item) => {
      acc[item.status] = item._count._all;
      return acc;
    }, {});

    const totalTasks = Object.values(taskCountsByStatus).reduce((s, n) => s + n, 0);
    const doneTasks = taskCountsByStatus.DONE ?? 0;
    const taskCompletionRate = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;

    const avgGoalProgress =
      goals.length > 0 ? Math.round(goals.reduce((s, g) => s + g.progress, 0) / goals.length) : 0;

    const avgQuizScore =
      quizAttempts.length > 0
        ? Math.round(quizAttempts.reduce((s, a) => s + a.score, 0) / quizAttempts.length)
        : 0;

    const scoredInterviews = interviewSessions.filter((i) => typeof i.overallScore === 'number');
    const avgInterviewScore =
      scoredInterviews.length > 0
        ? Math.round(
            scoredInterviews.reduce((s, i) => s + (i.overallScore ?? 0), 0) / scoredInterviews.length
          )
        : 0;

    return {
      windowDays: days,
      tasks: {
        total: totalTasks,
        byStatus: taskCountsByStatus,
        completedInWindow: completedTasksInWindow,
        overdue: overdueTasksCount,
        completionRatePercent: taskCompletionRate,
      },
      projects: {
        activeCount: projectsCount,
      },
      goals: {
        total: goals.length,
        averageProgressPercent: avgGoalProgress,
        milestonesTotal,
        milestonesCompleted,
      },
      learningAndCareer: {
        quizAttemptsInWindow: quizAttempts.length,
        averageQuizScore: avgQuizScore,
        completedInterviews: interviewSessions.length,
        averageInterviewScore: avgInterviewScore,
        indexedDocuments: documentsCount,
      },
      aiUsage: {
        requestsInWindow: aiUsageAgg._count._all,
        tokensInWindow: aiUsageAgg._sum.totalTokens ?? 0,
        estimatedCostUsd: Number((aiUsageAgg._sum.estimatedCostUsd ?? 0).toFixed(4)),
      },
    };
  },
};
