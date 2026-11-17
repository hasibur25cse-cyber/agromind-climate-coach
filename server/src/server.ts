import { app } from './app.js';
import { env } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';
import { logger } from './config/logger.js';

async function bootstrap() {
  try {
    logger.info('Initializing AgroMind Climate Coach Server...');

    // Start HTTP listener so /api/health and client proxy are immediately responsive
    const server = app.listen(env.PORT, () => {
      logger.info(
        `🌱 AgroMind Climate Coach API running at http://localhost:${env.PORT} in ${env.NODE_ENV} mode`,
      );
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

    const shutdown = async (signal: string) => {
      logger.info(`Received ${signal}. Shutting down gracefully...`);
      server.close(async () => {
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