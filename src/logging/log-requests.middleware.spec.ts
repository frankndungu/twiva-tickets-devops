import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { EventEmitter } from 'node:events';
import { logRequests } from './log-requests.middleware.js';

function send(method: string, originalUrl: string, statusCode: number) {
  const req = { method, originalUrl } as Request;
  const res = Object.assign(new EventEmitter(), { statusCode });
  const next = vi.fn() as NextFunction;

  logRequests(req, res as unknown as Response, next);
  return { res, next };
}

describe('logRequests', () => {
  let log: ReturnType<typeof vi.spyOn>;
  let warn: ReturnType<typeof vi.spyOn>;
  let error: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('passes the request on straight away', () => {
    const { next } = send('GET', '/events', 200);

    expect(next).toHaveBeenCalledTimes(1);
  });

  it('logs nothing until the response has finished', () => {
    send('GET', '/events', 200);

    expect(log).not.toHaveBeenCalled();
  });

  it('logs a successful request as info, with method, path, status and duration', () => {
    const { res } = send('GET', '/events', 200);
    res.emit('finish');

    expect(log).toHaveBeenCalledWith(
      expect.stringMatching(/^GET \/events 200 \d+ms$/),
    );
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  it('logs a 4xx response as a warning', () => {
    const { res } = send('GET', '/events/01JF3Z8Q4M2N5P6R7S8T9V0W1X', 404);
    res.emit('finish');

    expect(warn).toHaveBeenCalledWith(
      expect.stringMatching(
        /^GET \/events\/01JF3Z8Q4M2N5P6R7S8T9V0W1X 404 \d+ms$/,
      ),
    );
    expect(log).not.toHaveBeenCalled();
  });

  it('logs a 5xx response as an error', () => {
    const { res } = send('POST', '/events', 500);
    res.emit('finish');

    expect(error).toHaveBeenCalledWith(
      expect.stringMatching(/^POST \/events 500 \d+ms$/),
    );
  });

  it('leaves the query string out of the logged path', () => {
    const { res } = send('GET', '/events?owner=1042&token=abc', 200);
    res.emit('finish');

    expect(log).toHaveBeenCalledWith(
      expect.stringMatching(/^GET \/events 200 \d+ms$/),
    );
  });
});
