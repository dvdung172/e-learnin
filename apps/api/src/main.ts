import { createApi } from './app.ts';
import { readApiConfig } from './config.ts';
import { createLogger } from './logger.ts';

async function start(): Promise<void> {
  const config = readApiConfig(process.env);
  const logger = createLogger(config.logLevel);
  const app = await createApi(config, logger);

  let stopping = false;
  const shutdown = (): void => {
    if (stopping) return;
    stopping = true;
    const deadline = setTimeout(() => process.exit(1), 12_000);
    deadline.unref();
    app
      .close()
      .then(
        () => {
          clearTimeout(deadline);
          logger.info({ event: 'api.stopped' });
        },
        () => {
          clearTimeout(deadline);
          logger.error({ event: 'api.shutdown_failed' });
          process.exitCode = 1;
        },
      )
      .catch(() => process.exit(1));
  };

  try {
    await app.listen(config.port, config.host);
    process.once('SIGTERM', shutdown);
    process.once('SIGINT', shutdown);
    logger.info({ event: 'api.started', port: config.port });
  } catch {
    await app.close();
    throw new Error('API server failed to start.');
  }
}

try {
  await start();
} catch (error) {
  const detail =
    error instanceof Error && error.message.startsWith('Invalid API configuration:')
      ? error.message
      : 'API startup failed.';
  createLogger('error').error({ event: 'api.bootstrap_failed', detail });
  process.exitCode = 1;
}
