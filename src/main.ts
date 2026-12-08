import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { logRequests } from './logging/log-requests.middleware.js';
import { OtelConsoleLogger } from './logging/otel-console-logger.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    logger: new OtelConsoleLogger(),
  });
  app.use(logRequests);
  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
