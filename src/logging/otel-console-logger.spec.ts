import type { LogLevel } from '@nestjs/common';
import { SeverityNumber } from '@opentelemetry/api';
import { OtelConsoleLogger } from './otel-console-logger.js';

const emit = vi.hoisted(() => vi.fn());

vi.mock('@opentelemetry/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@opentelemetry/api')>()),
  logs: { getLogger: () => ({ emit }) },
}));

const ALL_LEVELS: LogLevel[] = [
  'verbose',
  'debug',
  'log',
  'warn',
  'error',
  'fatal',
];

describe('OtelConsoleLogger', () => {
  let stdout: ReturnType<typeof vi.spyOn>;
  let stderr: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    emit.mockClear();
    stdout = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('still prints to the console', () => {
    new OtelConsoleLogger().log('Nest application started', 'NestApplication');

    expect(stdout).toHaveBeenCalledWith(
      expect.stringContaining('Nest application started'),
    );
  });

  it('emits one log record with the message, severity and context', () => {
    new OtelConsoleLogger().log('Nest application started', 'NestApplication');

    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith({
      severityNumber: SeverityNumber.INFO,
      severityText: 'INFO',
      body: 'Nest application started',
      attributes: { 'nest.context': 'NestApplication' },
    });
  });

  it.each([
    ['verbose', SeverityNumber.TRACE, 'TRACE'],
    ['debug', SeverityNumber.DEBUG, 'DEBUG'],
    ['log', SeverityNumber.INFO, 'INFO'],
    ['warn', SeverityNumber.WARN, 'WARN'],
    ['error', SeverityNumber.ERROR, 'ERROR'],
    ['fatal', SeverityNumber.FATAL, 'FATAL'],
  ] as const)('maps Nest level %s to %s', (level, number, text) => {
    new OtelConsoleLogger({ logLevels: ALL_LEVELS })[level]('message');

    expect(emit).toHaveBeenCalledWith(
      expect.objectContaining({ severityNumber: number, severityText: text }),
    );
  });

  it('adds the stack trace of an error', () => {
    const stack = 'Error: boom\n    at handler (events.service.ts:1:1)';
    new OtelConsoleLogger().error('boom', stack, 'ExceptionsHandler');

    expect(stderr).toHaveBeenCalled();
    expect(emit).toHaveBeenCalledWith(
      expect.objectContaining({
        severityText: 'ERROR',
        body: 'boom',
        attributes: {
          'nest.context': 'ExceptionsHandler',
          'exception.stacktrace': stack,
        },
      }),
    );
  });

  it('omits the context attribute when there is no context', () => {
    new OtelConsoleLogger().log('no context');

    expect(emit).toHaveBeenCalledWith(
      expect.objectContaining({ body: 'no context', attributes: {} }),
    );
  });

  it('turns a non-string message into readable text', () => {
    new OtelConsoleLogger().log({ id: 42, status: 'draft' }, 'EventsService');

    expect(emit).toHaveBeenCalledWith(
      expect.objectContaining({ body: "{ id: 42, status: 'draft' }" }),
    );
  });

  it('treats a call without a level as info', () => {
    // printMessages' level parameter is optional in Nest's signature.
    const logger = new OtelConsoleLogger() as unknown as {
      printMessages(messages: unknown[]): void;
    };
    logger.printMessages(['no level']);

    expect(emit).toHaveBeenCalledWith(
      expect.objectContaining({ severityText: 'INFO', body: 'no level' }),
    );
  });
});
