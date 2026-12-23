import { createApp } from './app';
import { env } from './config/env';
import { disconnectDatabase } from './db/prisma';
import { jobRunner } from './modules/workflows/jobRunner';

const app = createApp();

if (!process.env.VERCEL) {
  const server = app.listen(env.PORT, () => {
    console.log(`🚀 Mindora AI Backend listening on port ${env.PORT} (${env.NODE_ENV})`);
    console.log(`📡 API Prefix: ${env.API_PREFIX}`);
    jobRunner.start(5000);
  });

  const shutdown = async (signal: string) => {
    console.log(`\n${signal} received. Shutting down gracefully...`);
    jobRunner.stop();
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

export default app;
