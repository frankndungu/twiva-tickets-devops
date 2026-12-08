import { ConsoleLogger, type LogLevel } from '@nestjs/common';
import { logs, SeverityNumber } from '@opentelemetry/api';
import { inspect } from 'node:util';

const SEVERITY: Record<LogLevel, [SeverityNumber, string]> = {
  verbose: [SeverityNumber.TRACE, 'TRACE'],
  debug: [SeverityNumber.DEBUG, 'DEBUG'],
  log: [SeverityNumber.INFO, 'INFO'],
  warn: [SeverityNumber.WARN, 'WARN'],
  error: [SeverityNumber.ERROR, 'ERROR'],
  fatal: [SeverityNumber.FATAL, 'FATAL'],
};

/**
 * Nest's console logger, plus one OpenTelemetry log record per message.
 *
 * Console output is unchanged. The records go to whatever logger provider the
 * OpenTelemetry SDK registered (OTLP to the Collector when
 * OTEL_LOGS_EXPORTER=otlp); without one, the API's no-op logger drops them.
 * A record written inside a request carries that request's trace context.
 */
export class OtelConsoleLogger extends ConsoleLogger {
  private readonly otelLogger = logs.getLogger('nestjs');

  protected override printMessages(
    messages: unknown[],
    context?: string,
    logLevel?: LogLevel,
    writeStreamType?: 'stdout' | 'stderr',
    errorStack?: unknown,
    params?: Record<string, unknown>,
  ): void {
    super.printMessages(
      messages,
      context,
      logLevel,
      writeStreamType,
      errorStack,
      params,
    );

    const [severityNumber, severityText] = SEVERITY[logLevel ?? 'log'];
    for (const message of messages) {
      this.otelLogger.emit({
        severityNumber,
        severityText,
        body: typeof message === 'string' ? message : inspect(message),
        attributes: {
          ...(context ? { 'nest.context': context } : {}),
          ...(typeof errorStack === 'string'
            ? { 'exception.stacktrace': errorStack }
            : {}),
        },
      });
    }
  }
}
