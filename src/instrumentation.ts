/**
 * OpenTelemetry preload. Run it with Node's --import flag so it finishes
 * before the application's own modules start loading:
 *
 *   node --env-file-if-exists=.env --import ./dist/instrumentation.js dist/main
 *
 * Never import this file from application code.
 */
import { register } from 'node:module';

// 1. Install OpenTelemetry's ESM loader hook. From now on, every module loaded
//    with `import` passes through it, so instrumentations can patch packages
//    that ESM code imports. NestJS 12 is ESM and does `import express from
//    'express'`, so without this hook Express would never be patched.
register('@opentelemetry/instrumentation/hook.mjs', import.meta.url);

// 2. Only now load the telemetry module. This must be a dynamic import: static
//    `import` statements are hoisted and run before any code in this file, so
//    a static import would load the SDK and the instrumentations before the
//    hook above exists.
const { startTelemetry } = await import('./telemetry/telemetry.js');

// 3. Construct the instrumentations (each installs its hooks) and start the
//    SDK. Shutdown is not wired to process signals yet; that is a later step.
startTelemetry();
