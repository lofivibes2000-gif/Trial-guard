import { buildServer } from './server.js';
import { loadEnv } from './env.js';

const env = loadEnv();
const { app, db } = await buildServer({ env });

const shutdown = async (signal: string) => {
  app.log.info(`${signal} received, shutting down`);
  await app.close();
  await db.close();
  process.exit(0);
};

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

try {
  await app.listen({ port: env.port, host: env.host });
  app.log.info(`TrialGuard API listening on ${env.apiBaseUrl} (${env.nodeEnv})`);
  if (!env.isProduction) {
    app.log.info(`Web app expected at ${env.webOrigins[0]}`);
  }
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
