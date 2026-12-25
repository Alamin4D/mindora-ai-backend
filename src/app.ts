import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { corsOptions } from './config/cors';
import { env } from './config/env';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { generalRateLimiter } from './middleware/rateLimiter';
import { requestContextMiddleware } from './middleware/requestContext';
import { analyticsRoutes } from './modules/analytics/analytics.routes';
import { authRoutes } from './modules/auth/auth.routes';
import { contentRoutes } from './modules/content/content.routes';
import { copilotRoutes } from './modules/copilot/copilot.routes';
import { documentsRoutes } from './modules/documents/documents.routes';
import { goalsRoutes } from './modules/goals/goals.routes';
import { healthRoutes } from './modules/health/health.routes';
import { interviewsRoutes } from './modules/interviews/interviews.routes';
import { notificationsRoutes } from './modules/notifications/notifications.routes';
import { projectsRoutes } from './modules/projects/projects.routes';
import { resumesRoutes } from './modules/resumes/resumes.routes';
import { studyRoutes } from './modules/study/study.routes';
import { tasksRoutes } from './modules/tasks/tasks.routes';
import { usageRoutes } from './modules/usage/usage.routes';
import { usersRoutes } from './modules/users/users.routes';
import { workflowsRoutes } from './modules/workflows/workflows.routes';
import { dashboardRoutes } from './modules/dashboard/dashboard.routes';
import { plannerRoutes } from './modules/planner/planner.routes';
import { careerRoutes } from './modules/career/career.routes';
import { studioRoutes } from './modules/studio/studio.routes';
import { settingsRoutes } from './modules/settings/settings.routes';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(requestContextMiddleware);
  app.use(helmet());
  app.use(cors(corsOptions));
  app.options('/{*splat}', cors(corsOptions));

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  const api = env.API_PREFIX;
  app.get('/', (_req, res) => {
  res.status(200).json({
    success: true,
    message: 'Mindora AI API is running',
    health: `${env.API_PREFIX}/health`,
  });
});
  app.use(`${api}/health`, healthRoutes);
  app.use(api, generalRateLimiter);

  app.use(`${api}/auth`, authRoutes);
  app.use(`${api}/users`, usersRoutes);
  app.use(`${api}/projects`, projectsRoutes);
  app.use(`${api}/tasks`, tasksRoutes);
  app.use(`${api}/goals`, goalsRoutes);
  app.use(`${api}/copilot`, copilotRoutes);
  app.use(`${api}/resumes`, resumesRoutes);
  app.use(`${api}/interviews`, interviewsRoutes);
  app.use(`${api}/documents`, documentsRoutes);
  app.use(`${api}/study`, studyRoutes);
  app.use(`${api}/analytics`, analyticsRoutes);
  app.use(`${api}/content`, contentRoutes);
  app.use(`${api}/workflows`, workflowsRoutes);
  app.use(`${api}/usage`, usageRoutes);
  app.use(`${api}/notifications`, notificationsRoutes);
  app.use(`${api}/dashboard`, dashboardRoutes);
  app.use(`${api}/planner`, plannerRoutes);
  app.use(`${api}/career`, careerRoutes);
  app.use(`${api}/studio`, studioRoutes);
  app.use(`${api}/settings`, settingsRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

const app = createApp();
export default app;
