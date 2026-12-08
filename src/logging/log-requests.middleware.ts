import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

const logger = new Logger('HTTP');

/**
 * Logs one line per finished request: method, path (without the query
 * string), status and duration. 5xx is logged as an error, 4xx as a warning,
 * anything else as info.
 */
export function logRequests(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const startedAt = performance.now();

  res.on('finish', () => {
    const status = res.statusCode;
    const path = req.originalUrl.split('?')[0];
    const ms = Math.round(performance.now() - startedAt);
    const message = `${req.method} ${path} ${status} ${ms}ms`;

    if (status >= 500) logger.error(message);
    else if (status >= 400) logger.warn(message);
    else logger.log(message);
  });

  next();
}
