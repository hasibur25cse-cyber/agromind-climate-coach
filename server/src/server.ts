import { app } from './app.js';
import { env } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';
import { logger } from './config/logger.js';
import { startScheduler } from './services/scheduler.js';

async function bootstrap() {
  try {
    logger.info('Initializing AgroMind Climate Coach Server...');

    // Start HTTP listener so /api/health and client proxy are immediately responsive
    const server = app.listen(env.PORT, () => {
      // (listen errors, e.g. EADDRINUSE, are handled just below)
      logger.info(
        `🌱 AgroMind Climate Coach API running at http://localhost:${env.PORT} in ${env.NODE_ENV} mode`,
      );
    });
    server.on('error', (error) => {
      logger.error({ err: error }, 'HTTP server failed to listen');
      process.exit(1);
    });

    // Connect to database asynchronously
    connectDB()
      .then(() => {
        logger.info('Database readiness confirmed for AgroMind API.');
      })
      .catch(() => {
        logger.warn(
          '⚠️ MongoDB connection pending or unreachable. Server is operational in degraded health mode. Check MONGODB_URI in server/.env.',
        );
      });

    // Automated flows (risk-alert push + market board-check reminder).
    // Env-gated, OFF by default — see docs/pipelines.md.
    const scheduler = startScheduler();

    let shuttingDown = false;
    const shutdown = async (signal: string) => {
      if (shuttingDown) return;
      shuttingDown = true;
      scheduler?.stop();
      logger.info(`Received ${signal}. Shutting down gracefully...`);
      // SSE streams (/api/events/stream) and keep-alive sockets never
      // end on their own, so server.close() alone can hang until the
      // platform SIGKILLs us mid-write. Force-exit after a grace period.
      const forceExit = setTimeout(() => {
        logger.warn('Graceful shutdown timed out; forcing exit.');
        process.exit(0);
      }, 10_000);
      forceExit.unref?.();
      server.close(async () => {
        clearTimeout(forceExit);
        await disconnectDB();
        logger.info('Server closed successfully.');
        process.exit(0);
      });
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
  } catch (error) {
    logger.error({ error }, 'Failed to start AgroMind server');
    process.exit(1);
  }
}

bootstrap();