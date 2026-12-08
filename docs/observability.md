# Observability

## 1. Overview

This project is a local DevOps and observability learning environment built around the Twiva Tickets API (NestJS 12, TypeORM, PostgreSQL 17). The goal is to learn how to collect, process, inspect and eventually visualize application telemetry, one component at a time.

This document records the first step: an OpenTelemetry Collector running in Docker Compose and verified with a manual test span sent from Postman.

## 2. Current architecture

```
NestJS application  ─ ─ (not yet) ─ ─▶  OpenTelemetry Collector  ──▶  Debug exporter
(not instrumented)                       OTLP/HTTP :4318                (container stdout)
```

**The NestJS application does not send any telemetry yet.** It has no OpenTelemetry packages and no instrumentation. The Collector currently receives only test data sent by hand (Postman, curl).

## 3. OpenTelemetry Collector

| Item | Value |
|---|---|
| Image | `otel/opentelemetry-collector:0.166.0`: the official **core** distribution, pinned (no `latest`) |
| Container name | `twiva-otel-collector` |
| Protocol and port | OTLP over HTTP on port **4318** (host `4318` → container `4318`); OTLP/gRPC (4317) is not enabled |
| Configuration file | [`docker/otel-collector-config.yaml`](../docker/otel-collector-config.yaml), mounted read-only at `/etc/otelcol/config.yaml` |

### Components

| Component | Type | Configuration | Role |
|---|---|---|---|
| `otlp` | receiver | `protocols.http.endpoint: 0.0.0.0:4318` | Accepts OTLP data over HTTP (`/v1/traces`). It listens on `0.0.0.0` because recent Collector versions default to `localhost`, which can't be reached through the published port. |
| `batch` | processor | defaults | Groups spans into batches before export. |
| `debug` | exporter | `verbosity: detailed` | Prints every span, with its resource attributes, to the container log. |

### Traces pipeline

```yaml
service:
  pipelines:
    traces:
      receivers: [otlp]
      processors: [batch]
      exporters: [debug]
```

So a span received on `otlp` passes through `batch` and is written by `debug`. Only a traces pipeline exists; metrics and logs are not configured.

### Docker Compose service

The Collector is a second service in the existing `docker-compose.yml`. The `postgres` service and its `postgres_data` volume are unchanged.

```yaml
  otel-collector:
    image: otel/opentelemetry-collector:0.166.0
    container_name: twiva-otel-collector
    restart: unless-stopped

    command: ['--config=/etc/otelcol/config.yaml']

    volumes:
      - ./docker/otel-collector-config.yaml:/etc/otelcol/config.yaml:ro

    ports:
      - '4318:4318'
```

| Setting | Purpose |
|---|---|
| `image` | Pins the Collector release so the setup doesn't change under you. |
| `container_name` | A stable name for `docker logs` and `docker inspect`. |
| `restart: unless-stopped` | Same policy as Postgres: comes back after a Docker restart unless you stopped it yourself. |
| `command` | Starts the Collector with the mounted configuration file. |
| `volumes` | Bind-mounts the config from the repository, read-only. After editing it, run `docker compose restart otel-collector`. |
| `ports` | Publishes OTLP/HTTP on the host so the application (run with `npm run start:dev`) and Postman can reach it. |
| no `depends_on` | Deliberate: the Collector has no dependency on PostgreSQL. |

### Validation

- `docker compose config --quiet` exits 0.
- `otelcol validate --config=/etc/otelcol/config.yaml`, run in a throwaway container from the same image, exits 0.
- On start-up the log shows `Starting HTTP server … "endpoint": "[::]:4318"`, followed by `Everything is ready. Begin running and processing data.`

## 4. Testing with Postman

A span was sent by hand to the Collector's OTLP/HTTP endpoint.

**Request**

- Method and URL: `POST http://localhost:4318/v1/traces`
- Header: `Content-Type: application/json`
- Body: OTLP JSON with one resource (`service.name = postman-test`), one instrumentation scope (`postman`) and one span (`postman-test-span`).

The body below has the shape of that request. Every value in it is the value the Collector printed for the Postman span (see the log further down).

```json
{
  "resourceSpans": [
    {
      "resource": {
        "attributes": [
          { "key": "service.name", "value": { "stringValue": "postman-test" } }
        ]
      },
      "scopeSpans": [
        {
          "scope": { "name": "postman" },
          "spans": [
            {
              "traceId": "5b8aa5a2d2c872e8321cf37308d69df2",
              "spanId": "051581bf3cb55c13",
              "name": "postman-test-span",
              "kind": 1,
              "startTimeUnixNano": "1765100000000000000",
              "endTimeUnixNano": "1765100001000000000",
              "status": { "code": 1 }
            }
          ]
        }
      ]
    }
  ]
}
```

Notes on the format:
- `traceId` is 32 hex characters and `spanId` is 16.
- `kind: 1` is `SPAN_KIND_INTERNAL`, and `status.code: 1` is `STATUS_CODE_OK`.
- Timestamps are Unix-epoch **nanoseconds**, written as strings. `1765100000000000000` is `2025-12-07 09:33:20 UTC`. Any time is accepted; the span didn't use the current time.

**Response**

`HTTP 200 OK`. A successful OTLP/HTTP export with JSON returns this body:

```json
{"partialSuccess":{}}
```

An empty `partialSuccess` means nothing was rejected. A malformed body returns `400`. During setup, a request whose timestamps weren't plain digit strings was rejected with `400` and a parse error.

**Collector debug output**

The debug exporter logged the span at `2026-12-08T08:12:43Z` (container log prefixes removed):

```
info  Traces  {"otelcol.component.id": "debug", "otelcol.signal": "traces", "resource spans": 1, "spans": 1}
info  ResourceSpans #0
Resource attributes:
     -> service.name: Str(postman-test)
ScopeSpans #0
InstrumentationScope postman
Span #0
    Trace ID       : 5b8aa5a2d2c872e8321cf37308d69df2
    Parent ID      :
    ID             : 051581bf3cb55c13
    Name           : postman-test-span
    Kind           : Internal
    Start time     : 2025-12-07 09:33:20 +0000 UTC
    End time       : 2025-12-07 09:33:21 +0000 UTC
    Status code    : Ok
    Status message :
```

This confirms that the receiver accepted the span, the batch processor passed it on, and the debug exporter printed the resource attribute, scope, trace ID, span ID and name exactly as sent.

![OpenTelemetry Collector receiving a test span](./OpenTelemetry.png)

The screenshot shows two spans. The first (`service.name: collector-smoke-test`, `smoke-test-span`, logged at 08:08:12) is an earlier check sent with curl right after the Collector started. The second (`service.name: postman-test`, `postman-test-span`, logged at 08:12:43) is the Postman test described above.

## 5. Commands

Start only the Collector, leaving PostgreSQL as it is:

```bash
docker compose up -d --no-deps otel-collector
```

Follow the Collector logs, including the debug exporter output:

```bash
docker compose logs -f otel-collector
```

Other useful commands:

```bash
docker compose ps                                                  # container status and ports
docker compose restart otel-collector                              # reload after editing the config
docker compose run --rm --no-deps otel-collector validate --config=/etc/otelcol/config.yaml   # check the config
```

## 6. Current progress and next milestone

### Working

- The Collector (`otel/opentelemetry-collector:0.166.0`) starts successfully.
- Its configuration validates (`otelcol validate` exits 0).
- The OTLP/HTTP receiver on port 4318 accepts telemetry (`HTTP 200`).
- The batch processor and debug exporter process the test span, and it appears in the Collector log.
- Postman successfully sends a manual test span.

### Not done yet

- The NestJS application is **not** instrumented and sends no telemetry.
- No metrics or logs pipelines exist; only traces.
- Telemetry is only printed to the console. Nothing stores or visualizes it (no Tempo, Prometheus, Loki or Grafana yet).

### Next milestone

1. Instrument the NestJS application with the OpenTelemetry SDK. Because the app is native ESM, load the SDK with `node --import` before the app's modules load.
2. Generate traces from real HTTP requests to the Events API.
3. Verify automatic PostgreSQL instrumentation: database spans from TypeORM/`pg` appear under the HTTP request spans.
