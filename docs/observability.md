# Observability

## 1. Overview

This project is a local DevOps and observability learning environment built around the Twiva Tickets API (NestJS 12, TypeORM, PostgreSQL 17). The goal is to learn how to collect, process, inspect and eventually visualize application telemetry, one component at a time.

This document records the steps so far: an OpenTelemetry Collector running in Docker Compose, verified with a manual test span sent from Postman, and the NestJS application sending real traces, metrics and logs through it to Tempo, Prometheus and Loki, all explored in Grafana.

## 2. Current architecture

```
NestJS application (OpenTelemetry SDK, loaded with --import)
        │  traces, metrics and logs over OTLP/HTTP
        ▼
OpenTelemetry Collector (OTLP/HTTP :4318)
        ├── traces ──▶  Tempo :3200              (+ debug exporter → container stdout)
        ├── metrics ─▶  :8889  ◀── scrape ──  Prometheus :9090
        └── logs ────▶  Loki :3100               (internal only)

Grafana :3001 queries Tempo, Prometheus and Loki, and shows the "Twiva Tickets API Overview" dashboard.
```

The application sends all three signals over OTLP/HTTP (`OTEL_METRICS_EXPORTER=otlp`, `OTEL_LOGS_EXPORTER=otlp`). The Collector has one pipeline per signal.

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
| `otlp` | receiver | `protocols.http.endpoint: 0.0.0.0:4318` | Accepts OTLP data over HTTP (`/v1/traces`, `/v1/metrics`, `/v1/logs`). It listens on `0.0.0.0` because recent Collector versions default to `localhost`, which can't be reached through the published port. |
| `batch` | processor | defaults | Groups spans, metrics and log records into batches before export. |
| `debug` | exporter | `verbosity: detailed` | Prints every span, with its resource attributes, to the container log. Kept for now to compare with what Tempo stores. |
| `otlp_http/tempo` | exporter | `endpoint: http://tempo:4318` | Forwards traces to Tempo, the trace storage backend (`grafana/tempo:3.1.1`, data on the `tempo_data` volume, API on `localhost:3200`). |
| `prometheus` | exporter | `endpoint: 0.0.0.0:8889` | Serves the received metrics for Prometheus to scrape at `otel-collector:8889` (not published on the host). |
| `otlp_http/loki` | exporter | `endpoint: http://loki:3100/otlp` | Sends logs to Loki's native OTLP endpoint. |

### Backends

| Service | Image | Port | Role |
|---|---|---|---|
| `tempo` | `grafana/tempo:3.1.1` | `3200` | Stores traces on the `tempo_data` volume. Configured in [`docker/tempo-config.yaml`](../docker/tempo-config.yaml). |
| `prometheus` | `prom/prometheus:v3.16.0` | `9090` | Scrapes the Collector every 15 s and stores metrics on the `prometheus_data` volume. Configured in [`docker/prometheus.yml`](../docker/prometheus.yml). |
| `loki` | `grafana/loki:3.7.11` | none (internal `3100`) | Stores logs on the `loki_data` volume, as a single process with filesystem storage. Configured in [`docker/loki-config.yaml`](../docker/loki-config.yaml). |
| `grafana` | `grafana/grafana:13.3.2` | `3001` (container `3000`) | Searches and displays traces, metrics and logs. Tempo (default), Prometheus and Loki are provisioned as data sources in [`docker/grafana/provisioning/datasources/`](../docker/grafana/provisioning/datasources/), and the API dashboard is provisioned from [`docker/grafana/dashboards/`](../docker/grafana/dashboards/) (see [Grafana dashboard](#grafana-dashboard)), and the alert rules from [`docker/grafana/provisioning/alerting/`](../docker/grafana/provisioning/alerting/) (see [Alerting](#alerting)). Data on the `grafana_data` volume. |

In Grafana, **Explore → Tempo** with the TraceQL query `{resource.service.name="twiva-tickets-api"}` lists the API's traces:

![Grafana Explore listing traces from the NestJS API (twiva-tickets-api)](./Grafana.png)

Clicking a trace ID opens it beside the list. Its 7 spans are the HTTP server span, four Express spans and two PostgreSQL spans:

![Trace 60ca2f02… for GET /events/:id (404) opened in Grafana: 7 spans, 12.29 ms](./Grafana-detail.png)

### Pipelines

```yaml
service:
  pipelines:
    traces:
      receivers: [otlp]
      processors: [batch]
      exporters: [debug, otlp_http/tempo]
    metrics:
      receivers: [otlp]
      processors: [batch]
      exporters: [prometheus]
    logs:
      receivers: [otlp]
      processors: [batch]
      exporters: [otlp_http/loki]
```

So a span received on `otlp` passes through `batch` and is sent to both `debug` and Tempo; metrics are served to Prometheus; log records go to Loki.

### Application logs

```
Nest Logger ─▶ OtelConsoleLogger ─┬─▶ console (unchanged)
                                  └─▶ OpenTelemetry logs API ─▶ SDK (OTLP) ─▶ Collector ─▶ Loki
```

- [`src/logging/otel-console-logger.ts`](../src/logging/otel-console-logger.ts) extends Nest's `ConsoleLogger`. Every message is still printed, and is also emitted once as an OpenTelemetry log record with its severity (`INFO`, `WARN`, `ERROR`, …), the logger context (`nest.context`) and, for errors, the stack trace. `main.ts` passes it to `NestFactory.create`.
- [`src/logging/log-requests.middleware.ts`](../src/logging/log-requests.middleware.ts) logs one line per finished request, such as `GET /events 200 7ms` (path without query string). 5xx is logged as an error, 4xx as a warning, everything else as info.
- A record written during a request carries that request's `trace_id` and `span_id`, so each log line can be matched to its trace in Tempo.
- Loki indexes `service_name` and `service_instance_id`; everything else (level, `nest_context`, `trace_id`, …) is stored as structured metadata. Example queries in **Explore → Loki**:

```logql
{service_name="twiva-tickets-api"}
{service_name="twiva-tickets-api"} | detected_level="warn"
{service_name="twiva-tickets-api"} | nest_context="HTTP" |= " 404 "
```

![Application logs queried in Grafana Explore using Loki: request lines at INFO and WARN, and Nest start-up messages](./Loki.png)

TypeORM's SQL query logging is printed straight to the console, not through Nest's logger, so it is not sent to Loki (its lines include parameter values).

### Grafana dashboard

**Twiva Tickets API Overview** is in the **Twiva Tickets** folder under **Dashboards** (`http://localhost:3001/d/twiva-tickets-api-overview`). It uses the Prometheus data source, shows the last hour and refreshes every 30 s.

| File | Purpose |
|---|---|
| [`docker/grafana/dashboards/twiva-tickets-api-overview.json`](../docker/grafana/dashboards/twiva-tickets-api-overview.json) | The dashboard definition, mounted read-only at `/etc/grafana/dashboards`. |
| [`docker/grafana/provisioning/dashboards/dashboards.yaml`](../docker/grafana/provisioning/dashboards/dashboards.yaml) | Tells Grafana to load every JSON file in that folder (rechecked every 30 s). Edits made in the Grafana UI can't be saved; change the JSON in the repository instead. |

Every query filters on `job="twiva-tickets-api"` and uses a 5-minute rate window. `http_client_request_duration_seconds` is not used, because it times the app's own exports to the Collector rather than API requests.

| Panel | Unit | Query (shortened) | What it shows |
|---|---|---|---|
| Request rate | req/s | `sum by (http_request_method, http_route) (rate(http_server_request_duration_seconds_count[5m]))` | Traffic per endpoint. |
| 4xx error rate | % | 4xx requests ÷ all requests | Share of client errors (bad input, not found). |
| 5xx error rate | % | 5xx requests (`or vector(0)`) ÷ all requests | Share of server errors; 0 when there is traffic but no 5xx. |
| HTTP request latency | ms | `histogram_quantile(0.50 / 0.95 / 0.99, sum by (le) (rate(http_server_request_duration_seconds_bucket[5m])))` | Typical (p50) and slow (p95, p99) response times. |
| PostgreSQL query duration | ms | p95 from `db_client_operation_duration_seconds_bucket`; average from `_sum` ÷ `_count`, by `db_operation_name` | How long the API waits on the database. |
| PostgreSQL connection pool | connections | `db_client_connection_count` by `db_client_connection_state`, `db_client_connection_max`, `db_client_connection_pending_requests` | Used and idle connections against the limit (10), and requests waiting for one. |

Both error panels divide by `(total > 0)`, so they are empty rather than wrong when there is no traffic.

![The Twiva Tickets API Overview dashboard in Grafana: request rate, 4xx and 5xx error rates, HTTP latency and PostgreSQL query duration](./Dashboard.png)

Limitations:

- The app exports metrics every 60 s, so new traffic takes up to a minute to appear.
- The pool gauges are snapshots taken at each export, and the pool closes idle connections quickly, so they often read 0 between bursts.
- Percentiles are estimated from histogram buckets (for example 25, 50 and 75 ms for HTTP), so p95 and p99 are approximate.
- Requests to unknown paths have no `http_route` and appear with an empty route in the request rate panel.

### Alerting

Grafana-managed alert rules, provisioned from [`docker/grafana/provisioning/alerting/alert-rules.yaml`](../docker/grafana/provisioning/alerting/alert-rules.yaml) into the **Twiva Tickets** folder (group `twiva-tickets-api`, evaluated every minute). Grafana's built-in Alertmanager is used; there is no separate Alertmanager and no contact point, so states are watched in **Alerting → Alert rules**. Restart Grafana after editing the file.

| Rule | Fires when | For | No data |
|---|---|---|---|
| API telemetry missing | `count(target_info{job="twiva-tickets-api"}) or vector(0)` < 1 | 2 min | Alerting |
| High 5xx error rate | 5xx share over 5 min > 5%, with at least 10 requests | 2 min | OK |
| High p95 latency | p95 over 5 min > 500 ms, with at least 10 requests | 5 min | OK |

"API telemetry missing" only shows that the app's metrics stopped arriving (about 5 minutes after the app stops, when the Collector drops stale metrics); it does not probe the API directly.

![The provisioned alert rules in Grafana's Alerting → Alert rules page: API telemetry missing, High 5xx error rate and High p95 latency, all Normal, in the Twiva Tickets folder](./Alert.png)

Verification:

- **High 5xx error rate:** with the threshold temporarily lowered to `> -1` (the API returned no 5xx), the rule went Pending, then Firing 2 minutes later. It returned to Normal once `> 0.05` was restored.
- **High p95 latency:** with the threshold temporarily lowered to `> 5 ms` (p95 was about 45 ms), the rule went Pending, then Firing 5 minutes later. It returned to Normal once `> 500` was restored.
- **API telemetry missing:** after the app was stopped, `target_info` disappeared about 4.5 minutes later. The rule went Pending, and Firing 2 minutes after that (about 7 minutes after the stop). It returned to Normal about 1.5 minutes after the app was restarted.

### Docker Compose service

The Collector is one of the services in `docker-compose.yml`, alongside `postgres`, `tempo`, `prometheus`, `loki` and `grafana`. The `postgres` service and its `postgres_data` volume are unchanged.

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

- Loki logs: Nest's log messages and one log line per request are exported over OTLP/HTTP (`OTEL_LOGS_EXPORTER=otlp`) to a Collector logs pipeline, which sends them to Loki (`grafana/loki:3.7.11`, `loki_data` volume). Grafana has Loki as a provisioned data source. Requests with 200, 404 and 400 outcomes were verified in Loki at `info` and `warn` levels, each line carrying the trace ID of its request in Tempo, and Prometheus metrics and Tempo traces kept working. See [Application logs](#application-logs).

- Grafana dashboard: **Twiva Tickets API Overview** is provisioned from the repository and shows request rate, 4xx and 5xx error rates, HTTP latency (p50, p95, p99), PostgreSQL query duration and connection pool usage from Prometheus. See [Grafana dashboard](#grafana-dashboard).
- Alerting: three Grafana-managed alert rules (API telemetry missing, High 5xx error rate, High p95 latency) are provisioned from the repository and were each verified to go Pending → Firing → Normal. See [Alerting](#alerting).

![Collector debug output showing HTTP server spans (GET /events and GET /events/:id) from the NestJS application](./Spans.png)

### Not done yet

- SLOs.
- Alert notifications (no contact point is configured yet).

### Next milestone

SLOs: define availability and latency objectives for the API, then turn the alerts into error-budget burn-rate alerts with a notification channel.
