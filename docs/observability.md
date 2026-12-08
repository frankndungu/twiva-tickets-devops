# Observability

## 1. Overview

This project is a local DevOps and observability learning environment built around the Twiva Tickets API (NestJS 12, TypeORM, PostgreSQL 17). The goal is to learn how to collect, process, inspect and eventually visualize application telemetry, one component at a time.

This document records the steps so far: an OpenTelemetry Collector running in Docker Compose, verified with a manual test span sent from Postman, and the NestJS application sending real traces to it.

## 2. Current architecture

```
NestJS application  ──── traces ────▶  OpenTelemetry Collector  ──┬──▶  Tempo (trace storage)  ◀── queries ──  Grafana
(OpenTelemetry SDK,                    OTLP/HTTP :4318              │     API on :3200                         UI on :3001
 loaded with --import)                                              └──▶  Debug exporter
                                                                          (container stdout)
```

The application sends traces only. Its metrics and logs exporters are disabled (`OTEL_METRICS_EXPORTER=none`, `OTEL_LOGS_EXPORTER=none`) because the Collector has only a traces pipeline.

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
| `debug` | exporter | `verbosity: detailed` | Prints every span, with its resource attributes, to the container log. Kept for now to compare with what Tempo stores. |
| `otlp_http/tempo` | exporter | `endpoint: http://tempo:4318` | Forwards traces to Tempo, the trace storage backend (`grafana/tempo:3.1.1`, data on the `tempo_data` volume, API on `localhost:3200`). |

### Trace backends

| Service | Image | Port | Role |
|---|---|---|---|
| `tempo` | `grafana/tempo:3.1.1` | `3200` | Stores traces on the `tempo_data` volume. Configured in [`docker/tempo-config.yaml`](../docker/tempo-config.yaml). |
| `grafana` | `grafana/grafana:13.3.2` | `3001` (container `3000`) | Searches and displays traces. Tempo is provisioned as its default data source (`http://tempo:3200`) in [`docker/grafana/provisioning/datasources/tempo.yaml`](../docker/grafana/provisioning/datasources/tempo.yaml). Data on the `grafana_data` volume. |

In Grafana, **Explore → Tempo** with the TraceQL query `{resource.service.name="twiva-tickets-api"}` lists the API's traces:

![Grafana Explore listing traces from the NestJS API (twiva-tickets-api)](./Grafana.png)

Clicking a trace ID opens it beside the list. Its 7 spans are the HTTP server span, four Express spans and two PostgreSQL spans:

![Trace 60ca2f02… for GET /events/:id (404) opened in Grafana: 7 spans, 12.29 ms](./Grafana-detail.png)

### Traces pipeline

```yaml
service:
  pipelines:
    traces:
      receivers: [otlp]
      processors: [batch]
      exporters: [debug, otlp_http/tempo]
```

So a span received on `otlp` passes through `batch` and is sent to both `debug` and Tempo. Only a traces pipeline exists; metrics and logs are not configured.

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

### Completed

- The OpenTelemetry Collector runs successfully using `otel/opentelemetry-collector:0.166.0`.
- The Collector configuration validates successfully.
- The NestJS application is instrumented using the OpenTelemetry SDK.
- Instrumentation loads before the application modules using Node's `--import`, because the project uses native ESM.
- Real HTTP requests generate traces.
- Automatic PostgreSQL instrumentation captures database spans from TypeORM/`pg`.
- HTTP and PostgreSQL spans were verified to share the same trace ID.
- Traces were verified to arrive at the Collector's debug exporter.
- Tempo trace storage: Grafana Tempo (`grafana/tempo:3.1.1`, monolithic mode, local storage on the `tempo_data` volume) receives traces from the Collector over OTLP/HTTP. A trace can be retrieved by ID from `http://localhost:3200/api/v2/traces/<trace-id>`, with its HTTP and PostgreSQL spans, and it survives a Tempo restart.
- Grafana trace exploration: Grafana (`grafana/grafana:13.3.2`, on `http://localhost:3001`) connects to Tempo through a provisioned data source. In **Explore → Tempo**, NestJS traces can be searched and opened, showing the HTTP, Express and PostgreSQL spans of each request.
- Prometheus metrics: the NestJS SDK exports metrics over OTLP/HTTP (`OTEL_METRICS_EXPORTER=otlp`) to a Collector metrics pipeline, whose `prometheus` exporter serves them on `otel-collector:8889`. Prometheus (`prom/prometheus:v3.16.0`, `prometheus_data` volume, `http://localhost:9090`) scrapes it, and Grafana has Prometheus as a provisioned data source. HTTP request metrics (`http_server_request_duration_seconds_*`, by route, method and status) were verified in Prometheus, and traces still reach Tempo.

In Grafana, **Explore → Prometheus** shows the HTTP request metrics, one series per route and status:

![Prometheus metrics visible in Grafana: HTTP request series for GET /events (200) and GET /events/:id (404)](./Prometheus.png)

Grouped by status code and route, with their measurements in a table (the values are `0` because no requests arrived in the query window):

![HTTP request metrics by status code and route, with their measurements](./Prometheus-2.png)

![Collector debug output showing HTTP server spans (GET /events and GET /events/:id) from the NestJS application](./Spans.png)

### Not done yet

- Loki log aggregation.
- Grafana dashboards.
- SLOs and alerting.

### Next milestone

Add Loki so application logs are collected and can be explored in Grafana alongside traces and metrics.
