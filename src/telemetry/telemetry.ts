import { ExpressInstrumentation } from '@opentelemetry/instrumentation-express';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { PgInstrumentation } from '@opentelemetry/instrumentation-pg';
import { NodeSDK } from '@opentelemetry/sdk-node';

export const DEFAULT_SERVICE_NAME = 'twiva-tickets-api';

/** What callers get back from startTelemetry(): a way to stop it again. */
export interface Telemetry {
  /** Flushes buffered spans to the exporter, then stops the SDK. */
  shutdown(): Promise<void>;
}

/**
 * Builds and starts the OpenTelemetry Node SDK with the HTTP, Express and
 * PostgreSQL instrumentations.
 *
 * Exporters are not configured here: with no `traceExporter` option, the SDK
 * builds them from the standard environment variables (OTEL_TRACES_EXPORTER,
 * OTEL_EXPORTER_OTLP_ENDPOINT, OTEL_EXPORTER_OTLP_PROTOCOL, ...).
 * OTEL_SDK_DISABLED=true makes start() a no-op.
 *
 * Call it before the libraries it instruments are loaded: each instrumentation
 * installs its module hooks as soon as it is constructed.
 */
export function startTelemetry(): Telemetry {
  const sdk = new NodeSDK({
    // NodeSDK applies `serviceName` after reading OTEL_SERVICE_NAME, so it
    // would override the variable: read the variable here and fall back.
    serviceName: process.env.OTEL_SERVICE_NAME?.trim() || DEFAULT_SERVICE_NAME,
    instrumentations: [
      new HttpInstrumentation(),
      new ExpressInstrumentation(),
      new PgInstrumentation({
        // Never record bound parameter values (db.postgresql.values): they
        // can hold personal data. The parameterised SQL text is still recorded.
        enhancedDatabaseReporting: false,
        // Only trace queries that run inside an existing span, such as an
        // incoming HTTP request. Queries with no parent (TypeORM's start-up
        // queries, pool connects) produce no spans.
        requireParentSpan: true,
      }),
    ],
  });

  sdk.start();

  return { shutdown: () => sdk.shutdown() };
}
