import { ExpressInstrumentation } from '@opentelemetry/instrumentation-express';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { PgInstrumentation } from '@opentelemetry/instrumentation-pg';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { DEFAULT_SERVICE_NAME, startTelemetry } from './telemetry.js';

// Constructing a real instrumentation installs module hooks in this process,
// and a real SDK would export spans. The tests replace all four classes and
// check what the module passes to them.
const sdk = vi.hoisted(() => ({
  start: vi.fn(),
  shutdown: vi.fn(),
}));

vi.mock('@opentelemetry/sdk-node', () => ({
  NodeSDK: vi.fn(function () {
    return sdk;
  }),
}));
vi.mock('@opentelemetry/instrumentation-http', () => ({
  HttpInstrumentation: vi.fn(function (config?: unknown) {
    return { name: 'http', config };
  }),
}));
vi.mock('@opentelemetry/instrumentation-express', () => ({
  ExpressInstrumentation: vi.fn(function (config?: unknown) {
    return { name: 'express', config };
  }),
}));
vi.mock('@opentelemetry/instrumentation-pg', () => ({
  PgInstrumentation: vi.fn(function (config?: unknown) {
    return { name: 'pg', config };
  }),
}));

/** The configuration object startTelemetry() handed to `new NodeSDK()`. */
function sdkConfig() {
  expect(NodeSDK).toHaveBeenCalledTimes(1);
  return vi.mocked(NodeSDK).mock.calls[0][0]!;
}

describe('startTelemetry', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('OTEL_SERVICE_NAME', undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe('service name', () => {
    it(`defaults to "${DEFAULT_SERVICE_NAME}"`, () => {
      startTelemetry();
      expect(sdkConfig().serviceName).toBe('twiva-tickets-api');
    });

    it('uses OTEL_SERVICE_NAME when it is set', () => {
      vi.stubEnv('OTEL_SERVICE_NAME', 'twiva-tickets-staging');
      startTelemetry();
      expect(sdkConfig().serviceName).toBe('twiva-tickets-staging');
    });

    it('trims surrounding whitespace from OTEL_SERVICE_NAME', () => {
      vi.stubEnv('OTEL_SERVICE_NAME', '  twiva-tickets-api-local ');
      startTelemetry();
      expect(sdkConfig().serviceName).toBe('twiva-tickets-api-local');
    });

    it.each([
      ['empty', ''],
      ['blank', '   '],
    ])('falls back to the default when OTEL_SERVICE_NAME is %s', (_, value) => {
      vi.stubEnv('OTEL_SERVICE_NAME', value);
      startTelemetry();
      expect(sdkConfig().serviceName).toBe(DEFAULT_SERVICE_NAME);
    });
  });

  describe('instrumentations', () => {
    it('registers exactly HTTP, Express and PostgreSQL', () => {
      startTelemetry();

      expect(sdkConfig().instrumentations).toEqual([
        { name: 'http', config: undefined },
        { name: 'express', config: undefined },
        { name: 'pg', config: expect.any(Object) },
      ]);
      expect(HttpInstrumentation).toHaveBeenCalledTimes(1);
      expect(ExpressInstrumentation).toHaveBeenCalledTimes(1);
      expect(PgInstrumentation).toHaveBeenCalledTimes(1);
    });

    it('configures PostgreSQL to omit parameter values and require a parent span', () => {
      startTelemetry();

      expect(PgInstrumentation).toHaveBeenCalledWith({
        enhancedDatabaseReporting: false,
        requireParentSpan: true,
      });
    });
  });

  describe('exporters', () => {
    it('leaves exporter setup to the OTEL_* environment variables', () => {
      startTelemetry();

      const config = sdkConfig();
      expect(config).not.toHaveProperty('traceExporter');
      expect(config).not.toHaveProperty('spanProcessors');
      expect(Object.keys(config).sort()).toEqual([
        'instrumentations',
        'serviceName',
      ]);
    });
  });

  describe('lifecycle', () => {
    it('starts the SDK once, after constructing it', () => {
      startTelemetry();

      expect(sdk.start).toHaveBeenCalledTimes(1);
      expect(vi.mocked(NodeSDK).mock.invocationCallOrder[0]).toBeLessThan(
        sdk.start.mock.invocationCallOrder[0],
      );
    });

    it('does not shut down until asked to', () => {
      startTelemetry();
      expect(sdk.shutdown).not.toHaveBeenCalled();
    });

    it('shutdown() delegates to the SDK and resolves when it has flushed', async () => {
      sdk.shutdown.mockResolvedValueOnce(undefined);
      const telemetry = startTelemetry();

      await expect(telemetry.shutdown()).resolves.toBeUndefined();
      expect(sdk.shutdown).toHaveBeenCalledTimes(1);
    });

    it('shutdown() passes on an SDK shutdown failure', async () => {
      const error = new Error('exporter unreachable');
      sdk.shutdown.mockRejectedValueOnce(error);
      const telemetry = startTelemetry();

      await expect(telemetry.shutdown()).rejects.toBe(error);
    });
  });
});
