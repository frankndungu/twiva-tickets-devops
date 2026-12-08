import { register } from 'node:module';

// The preload runs entirely as a side effect of being imported. These tests
// import it with Node's module API and the telemetry module replaced, and
// record the order in which things happen.
// Do not import './telemetry/telemetry.js' at the top of this file: that would
// load the module before the preload runs and hide an ordering bug.
const events = vi.hoisted((): string[] => []);

vi.mock('node:module', () => ({
  register: vi.fn(() => {
    events.push('register ESM hook');
  }),
}));

vi.mock('./telemetry/telemetry.js', () => {
  // Runs when the telemetry module is first loaded.
  events.push('load telemetry module');
  return {
    startTelemetry: vi.fn(() => {
      events.push('start telemetry');
    }),
  };
});

describe('instrumentation preload', () => {
  beforeAll(async () => {
    await import('./instrumentation.js');
  });

  it("registers OpenTelemetry's supported ESM hook, relative to this file", () => {
    expect(register).toHaveBeenCalledTimes(1);
    expect(register).toHaveBeenCalledWith(
      '@opentelemetry/instrumentation/hook.mjs',
      expect.stringMatching(/^file:\/\/.*\/src\/instrumentation\.ts$/),
    );
  });

  it('registers the hook before the telemetry module is even loaded', () => {
    expect(events).toEqual([
      'register ESM hook',
      'load telemetry module',
      'start telemetry',
    ]);
  });

  it('starts telemetry exactly once', async () => {
    const { startTelemetry } = await import('./telemetry/telemetry.js');
    expect(startTelemetry).toHaveBeenCalledTimes(1);
  });
});
