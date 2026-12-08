# Twiva Tickets DevOps

A NestJS ticketing API, used as a hands-on lab for observability. The API sends its traces, metrics and logs through OpenTelemetry to Tempo, Prometheus and Loki. Grafana shows them on a provisioned dashboard and evaluates alert rules. Everything runs locally with Docker Compose.

> **Status:** learning project, built in stages. It runs on a developer machine and is **not production-ready**. See [Current status](#current-status) for what is finished and what is planned.

## Contents

- [Overview](#overview)
- [Why this project exists](#why-this-project-exists)
- [Architecture](#architecture)
- [Technology stack](#technology-stack)
- [Features](#features)
- [Screenshots](#screenshots)
- [Prerequisites](#prerequisites)
- [Local setup](#local-setup)
- [Environment variables](#environment-variables)
- [Observability tools](#observability-tools)
- [Testing and verification](#testing-and-verification)
- [Stopping the services](#stopping-the-services)
- [Project structure](#project-structure)
- [Current status](#current-status)
- [Learning roadmap](#learning-roadmap)
- [Further documentation](#further-documentation)

## Overview

The application is the **Twiva Tickets API**, built with NestJS 12, TypeORM and PostgreSQL 17. The database schema covers events, event tiers, ticket orders, tickets, ledger entries and RentGear referrals. So far only the **Events** endpoints are exposed over HTTP:

| Method | Path          | Result                                                                                                |
| ------ | ------------- | ----------------------------------------------------------------------------------------------------- |
| `GET`  | `/events`     | `200` with a list of events                                                                           |
| `GET`  | `/events/:id` | `200` with the event, `400` if the id is not a ULID, `404` if there is no such event                  |
| `POST` | `/events`     | `201` with the created event, `400` for an invalid body, `409` for a duplicate `rentgear_referral_id` |

The full API contract is in [docs/events-api.md](docs/events-api.md). A Postman collection is in [`postman/`](postman/).

Around the API, Docker Compose runs a local observability stack: an OpenTelemetry Collector, Tempo for traces, Prometheus for metrics, Loki for logs, and Grafana to explore all three.

## Why this project exists

After the hackathon, we built working applications, but no observability tooling to monitor what was happening under the hood. There was no central place to track application performance, inspect errors, follow requests or understand how the system behaved.

I decided to build this project to address that gap. The goal was to establish an observability stack around the Twiva Tickets API so that its behaviour could be monitored through metrics, logs, traces, dashboards and alerts.

1. A tested Events API on PostgreSQL.
2. An OpenTelemetry Collector, tested with a span sent by hand.
3. OpenTelemetry SDK instrumentation of the NestJS app (HTTP, Express and PostgreSQL).
4. Trace storage in Tempo, explored in Grafana.
5. Metrics in Prometheus.
6. Logs in Loki, linked to their traces.
7. A Grafana dashboard provisioned from the repository.
8. Grafana alert rules provisioned from the repository.

[docs/observability.md](docs/observability.md) records how each part works and how it was verified.

## Architecture

```mermaid
flowchart LR
    client["Client<br/>curl or Postman"] -->|HTTP| api["NestJS API<br/>OpenTelemetry SDK"]

    subgraph compose["Docker Compose"]
        pg[("PostgreSQL 17<br/>host port 5433")]
        col["OpenTelemetry Collector<br/>OTLP/HTTP 4318"]
        tempo[("Tempo<br/>traces")]
        prom[("Prometheus<br/>metrics")]
        loki[("Loki<br/>logs")]
        grafana["Grafana<br/>dashboard and alert rules"]
    end

    api -->|SQL| pg
    api -->|"traces, metrics, logs (OTLP/HTTP)"| col
    col -->|traces| tempo
    col -->|logs| loki
    prom -->|"scrapes :8889"| col
    grafana --> tempo
    grafana --> prom
    grafana --> loki
```

- The API runs on your machine with Node.js. Everything else runs in Docker Compose.
- The OpenTelemetry SDK is loaded before the app with Node's `--import` flag, because the project is native ESM.
- The Collector has one pipeline per signal:
  - traces go to Tempo, and are also printed to the Collector's own log;
  - metrics are served on port 8889 for Prometheus to scrape;
  - logs go to Loki.
- Loki has no host port. The Collector and Grafana reach it inside the Compose network.

## Technology stack

| Area                    | Technology                                                                            |
| ----------------------- | ------------------------------------------------------------------------------------- |
| API                     | NestJS 12 (ESM), TypeScript 6, Express                                                |
| Database                | PostgreSQL 17, TypeORM 1 with migrations                                              |
| Validation              | `class-validator`, `class-transformer`, ULID ids                                      |
| Instrumentation         | OpenTelemetry SDK for Node.js: HTTP, Express and `pg` instrumentations                |
| Telemetry pipeline      | OpenTelemetry Collector `0.166.0` (core distribution)                                 |
| Traces                  | Grafana Tempo `3.1.1`                                                                 |
| Metrics                 | Prometheus `v3.16.0`                                                                  |
| Logs                    | Grafana Loki `3.7.11`                                                                 |
| Dashboards and alerting | Grafana `13.3.2`, with data sources, dashboard and alert rules provisioned from files |
| Tests                   | Vitest 4, Supertest, V8 coverage                                                      |
| Lint and format         | oxlint, Prettier                                                                      |
| Local infrastructure    | Docker Compose                                                                        |

## Features

**API**

- Events endpoints with request validation. Unknown fields are rejected, and ids are server-generated ULIDs.
- Errors use consistent status codes: `400`, `404` and `409`.
- The database schema is managed with TypeORM migrations. `synchronize` is off.

**Tests**

- Unit, integration and end-to-end tests, run as three Vitest projects.
- Integration and e2e tests each create a throwaway `*_test` database, and refuse to run against the development database.
- `npm run test:cov` fails if coverage drops below 100%.

**Observability**

- Traces of every request, with spans for HTTP, Express and PostgreSQL.
- HTTP server, PostgreSQL query and connection-pool metrics, stored in Prometheus.
- Logs:
  - Nest's log messages, plus one log line per request;
  - stored in Loki with the `trace_id` of their request, so a log line can be matched to its trace in Tempo.
- The **Twiva Tickets API Overview** Grafana dashboard:
  - request rate;
  - 4xx and 5xx error rates;
  - p50, p95 and p99 latency;
  - PostgreSQL query duration and connection pool.
- Three Grafana-managed alert rules:
  - **API telemetry missing**;
  - **High 5xx error rate**;
  - **High p95 latency**.

  Alert states are shown only in Grafana. No notifications are sent yet.

- Every Grafana data source, the dashboard and the alert rules are provisioned from files in this repository.

## Screenshots

### Grafana dashboard

The provisioned **Twiva Tickets API Overview** dashboard, showing request rate, error rates, HTTP latency and PostgreSQL query duration.

![The Twiva Tickets API Overview dashboard in Grafana](docs/Dashboard.png)

### Alert rules

The three provisioned alert rules in Grafana under **Alerting → Alert rules**, in the **Twiva Tickets** folder and the `twiva-tickets-api` group, all in the Normal state.

![The three provisioned Grafana alert rules, all Normal](docs/Alert.png)

### Traces in Tempo

Grafana Explore listing the API's traces, found with the TraceQL query `{resource.service.name="twiva-tickets-api"}`.

![Grafana Explore listing traces from the twiva-tickets-api service](docs/Grafana.png)

A single trace for `GET /events/:id`. It contains the HTTP server span, four Express spans and two PostgreSQL spans.

![A trace opened in Grafana, showing HTTP, Express and PostgreSQL spans](docs/Grafana-detail.png)

### Logs in Loki

Application logs in Grafana Explore: request lines at INFO and WARN level, and Nest start-up messages.

![Application logs queried in Grafana Explore using Loki](docs/Loki.png)

### Metrics in Prometheus

HTTP request metrics in Grafana Explore, one series per route and status code.

![HTTP request series for GET /events and GET /events/:id in Grafana](docs/Prometheus.png)

The same metrics grouped by status code and route, in a table.

![HTTP request metrics grouped by status code and route](docs/Prometheus-2.png)

### OpenTelemetry Collector

The Collector's debug output for a test span sent by hand, before the app was instrumented.

![OpenTelemetry Collector debug output for a test span](docs/OpenTelemetry.png)

The Collector's debug output for HTTP server spans sent by the NestJS app.

![Collector debug output with HTTP server spans from the NestJS app](docs/Spans.png)

## Prerequisites

| Software                                                 | Notes                                                                                                                                                           |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Git](https://git-scm.com/)                              | To clone the repository.                                                                                                                                        |
| [Node.js](https://nodejs.org/) 22 LTS or later, with npm | The project was developed on Node.js 24.21 and npm 12.2. The `start:prod` script uses Node's `--env-file-if-exists` flag, so very old Node versions won't work. |
| [Docker](https://www.docker.com/) with Docker Compose v2 | Docker Desktop on Windows and macOS. Developed on Docker 29.9 with Compose v5.6.                                                                                |
| `curl`                                                   | To send sample requests. It is included in Windows 10 and later, macOS and most Linux distributions.                                                            |
| [Postman](https://www.postman.com/) (optional)           | To use the collection in [`postman/`](postman/).                                                                                                                |

These host ports must be free:

| Port   | Used by                                      |
| ------ | -------------------------------------------- |
| `3000` | The API (change it with `PORT`).             |
| `3001` | Grafana                                      |
| `3200` | Tempo                                        |
| `4318` | OpenTelemetry Collector (OTLP/HTTP)          |
| `5433` | PostgreSQL (change it with `POSTGRES_PORT`). |
| `9090` | Prometheus                                   |

The commands below are written for a Bash shell: Git Bash on Windows, or a terminal on macOS or Linux.

## Local setup

### 1. Clone the repository

```bash
git clone https://github.com/frankndungu/twiva-tickets-devops.git
cd twiva-tickets-devops
```

### 2. Install dependencies

```bash
npm install
```

### 3. Create your `.env` file

```bash
cp .env.example .env
```

At minimum, change `POSTGRES_PASSWORD` from `change_me`. The defaults for everything else work as they are. See [Environment variables](#environment-variables) for details. `.env` is listed in `.gitignore` and must never be committed.

### 4. Start the infrastructure

```bash
docker compose up -d
docker compose ps
```

This starts six containers:

- `twiva-tickets-db` (PostgreSQL)
- `twiva-otel-collector`
- `twiva-tempo`
- `twiva-prometheus`
- `twiva-loki`
- `twiva-grafana`

Docker Compose reads the `POSTGRES_*` values from `.env`. Data is kept in named volumes: `postgres_data`, `tempo_data`, `prometheus_data`, `loki_data` and `grafana_data`.

> The Postgres password is only applied when the `postgres_data` volume is first created. If you change `POSTGRES_PASSWORD` later, the existing database keeps its old password.

### 5. Run the database migrations

The app does not create tables on its own (`synchronize: false`). Run the migrations once, and again whenever a new migration is added:

```bash
npm run migration:run -- -d src/database/data-source.ts
```

To check which migrations have been applied:

```bash
npm run migration:show -- -d src/database/data-source.ts
```

The `-d` flag is required. It points the TypeORM CLI at the project's data source.

### 6. Build and start the API

```bash
npm run build
npm run start:prod
```

`start:prod` loads `.env` and the OpenTelemetry preload (`dist/instrumentation.js`), then starts the app. The API listens on `http://localhost:3000`, or on `PORT` if you set one. Stop it with `Ctrl+C`.

For development with automatic rebuilds, use this instead:

```bash
npm run start:dev
```

It also loads the preload from `dist/`, so `.env` must exist.

### 7. Send sample traffic

Each of these requests produces a trace, metric data points and a log line:

```bash
# 200: list events
curl -i http://localhost:3000/events

# 400: the id is not a ULID
curl -i http://localhost:3000/events/not-a-ulid

# 404: a valid ULID with no event
curl -i http://localhost:3000/events/01JF3Z8Q4M2N5P6R7S8T9V0W1X

# 201: create an event (409 if you send the same rentgear_referral_id twice)
curl -i -X POST http://localhost:3000/events \
  -H "Content-Type: application/json" \
  -d '{
    "owner_user_id": 1042,
    "title": "Nairobi Jazz Nights",
    "venue": "Alliance Française, Loita Street",
    "city": "Nairobi",
    "starts_at": "2027-02-14T18:00:00.000Z",
    "ends_at": "2027-02-14T23:00:00.000Z",
    "rentgear_referral_id": "RG-README-001"
  }'
```

The `POST` request writes a row to your development database.

The dashboard and the 5xx and latency alert rules need some steady traffic. The alert rules ignore any 5-minute window with fewer than 10 requests. To send a burst of requests:

```bash
for i in $(seq 1 30); do curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/events; done
```

### 8. Check that telemetry arrives

| Signal       | Where to look                                                                                                      | What you should see                                                                                       |
| ------------ | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| Traces       | Grafana → **Explore** → **Tempo**, TraceQL `{resource.service.name="twiva-tickets-api"}`                           | One trace per request, with HTTP, Express and PostgreSQL spans.                                           |
| Traces (raw) | `docker compose logs -f otel-collector`                                                                            | The Collector's debug exporter prints each span.                                                          |
| Metrics      | Prometheus at `http://localhost:9090`, query `http_server_request_duration_seconds_count{job="twiva-tickets-api"}` | One series per method, route and status code.                                                             |
| Logs         | Grafana → **Explore** → **Loki**, LogQL `{service_name="twiva-tickets-api"}`                                       | One line per request, such as `GET /events 200 7ms`, plus Nest start-up messages.                         |
| Dashboard    | `http://localhost:3001/d/twiva-tickets-api-overview`                                                               | Panels fill in as traffic arrives.                                                                        |
| Alerts       | Grafana → **Alerting** → **Alert rules**                                                                           | Three rules in the **Twiva Tickets** folder. All should be Normal once the app has run for a few minutes. |

The app exports metrics every 60 seconds, so new traffic can take up to a minute to show up in Prometheus and on the dashboard.

## Environment variables

`.env.example` lists the variables to set. The app and the Docker Compose file both read `.env`.

| Variable                      | Example value           | Used by                         | Purpose                                                                                                                                        |
| ----------------------------- | ----------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `POSTGRES_DB`                 | `twiva_tickets`         | Compose, app, migrations        | Development database name.                                                                                                                     |
| `POSTGRES_USER`               | `twiva_user`            | Compose, app, migrations, tests | Database user.                                                                                                                                 |
| `POSTGRES_PASSWORD`           | `change_me`             | Compose, app, migrations, tests | Database password. **Change it.**                                                                                                              |
| `POSTGRES_PORT`               | `5433`                  | Compose, app, migrations, tests | Host port for Postgres. The container listens on 5432 inside Docker.                                                                           |
| `OTEL_SERVICE_NAME`           | `twiva-tickets-api`     | OpenTelemetry SDK               | Service name on every trace, metric and log. The Grafana queries, dashboard and alert rules filter on `twiva-tickets-api`, so keep this value. |
| `OTEL_EXPORTER_OTLP_PROTOCOL` | `http/protobuf`         | OpenTelemetry SDK               | The Collector only accepts OTLP over HTTP.                                                                                                     |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | `http://localhost:4318` | OpenTelemetry SDK               | The Collector's OTLP/HTTP endpoint.                                                                                                            |
| `OTEL_METRICS_EXPORTER`       | `otlp`                  | OpenTelemetry SDK               | Sends metrics to the Collector.                                                                                                                |
| `OTEL_LOGS_EXPORTER`          | `otlp`                  | OpenTelemetry SDK               | Sends logs to the Collector.                                                                                                                   |

These optional variables are read by the code but are not in `.env.example`:

| Variable        | Default     | Purpose                                                                   |
| --------------- | ----------- | ------------------------------------------------------------------------- |
| `PORT`          | `3000`      | HTTP port for the API.                                                    |
| `POSTGRES_HOST` | `localhost` | Database host for the app, the migrations and the tests.                  |
| `NODE_ENV`      | unset       | When set to `development`, TypeORM prints its SQL queries to the console. |

The `OTEL_*` variables are read by the OpenTelemetry preload, which runs before Nest loads its configuration. That is why the start scripts pass `.env` to Node directly.

## Observability tools

| Tool                    | URL                                                | Notes                                                                                                                                                             |
| ----------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Grafana                 | http://localhost:3001                              | On first start the login is `admin` / `admin`, and Grafana asks you to choose a new password. The Tempo, Prometheus and Loki data sources are already configured. |
| API dashboard           | http://localhost:3001/d/twiva-tickets-api-overview | **Dashboards** → **Twiva Tickets** → **Twiva Tickets API Overview**.                                                                                              |
| Alert rules             | http://localhost:3001/alerting/list                | Folder **Twiva Tickets**, group `twiva-tickets-api`.                                                                                                              |
| Prometheus              | http://localhost:9090                              | Query metrics directly. **Status** → **Target health** shows the Collector scrape.                                                                                |
| Tempo API               | http://localhost:3200                              | For example `http://localhost:3200/api/v2/traces/<trace-id>`. Use Grafana to search traces.                                                                       |
| OpenTelemetry Collector | http://localhost:4318                              | OTLP/HTTP receiver: `/v1/traces`, `/v1/metrics`, `/v1/logs`.                                                                                                      |
| Loki                    | no host port                                       | Query it through Grafana → **Explore** → **Loki**.                                                                                                                |

The dashboard and alert rules are provisioned and can't be saved from the Grafana UI. Change the files under [`docker/grafana/`](docker/grafana/) instead, then run `docker compose restart grafana`.

The rules, their thresholds and how each was tested are described in [docs/observability.md](docs/observability.md#alerting).

## Testing and verification

```bash
npm test                  # unit tests: no database needed
npm run test:integration  # needs Postgres from docker compose
npm run test:e2e          # needs Postgres from docker compose
npm run test:all          # all three levels
npm run test:cov          # all three levels with coverage; fails below 100%
npm run lint              # oxlint
```

Integration and e2e tests:

- create their own databases, `twiva_tickets_integration_test` and `twiva_tickets_e2e_test`, on the same Postgres server;
- apply the migrations to them;
- drop them afterwards.

They never use `POSTGRES_DB`. The coverage report is written to `coverage/`.

To validate the infrastructure configuration:

```bash
docker compose config --quiet
docker compose run --rm --no-deps otel-collector validate --config=/etc/otelcol/config.yaml
```

Both commands print nothing and exit 0 when the configuration is valid.

## Stopping the services

1. Stop the API with `Ctrl+C` in its terminal.
2. Stop the containers and keep all data:

   ```bash
   docker compose stop
   ```

   Start them again later with `docker compose up -d`.

`docker compose down` also removes the containers and the network. Your data survives, because the named volumes are kept.

> **Warning:** do not run `docker compose down -v`. The `-v` flag deletes the volumes, and with them the database, the stored traces, metrics and logs, and Grafana's own data.

## Project structure

```
.
├── docker/
│   ├── otel-collector-config.yaml    # Collector receivers, processors, exporters, pipelines
│   ├── tempo-config.yaml             # Tempo, monolithic mode with local storage
│   ├── prometheus.yml                # Scrapes the Collector's metrics endpoint
│   ├── loki-config.yaml              # Loki, single process with filesystem storage
│   └── grafana/
│       ├── dashboards/               # Dashboard JSON (Twiva Tickets API Overview)
│       └── provisioning/
│           ├── datasources/          # Tempo, Prometheus and Loki data sources
│           ├── dashboards/           # Dashboard provider
│           └── alerting/             # Alert rules
├── docs/
│   ├── observability.md              # How the observability stack works and was verified
│   ├── events-api.md                 # API contract, testing strategy, coverage
│   └── *.png                         # Screenshots used in the docs and this README
├── postman/                          # Postman collection for the Events API
├── src/
│   ├── main.ts                       # Creates the app and listens on PORT
│   ├── app.module.ts                 # Root module: config, TypeORM, feature modules
│   ├── instrumentation.ts            # OpenTelemetry preload, loaded with --import
│   ├── telemetry/                    # OpenTelemetry SDK setup
│   ├── logging/                      # Logger that also emits OTel logs; request log middleware
│   ├── database/                     # TypeORM CLI data source and migrations
│   ├── events/                       # Events controller, service, DTO, entity
│   ├── common/pipes/                 # ULID validation pipe
│   └── event-tiers/, tickets/, ticket-orders/,
│       ledger-entries/, rentgear-referrals/   # Entities and modules, no HTTP endpoints yet
├── test/                             # e2e and integration tests, test database setup
├── docker-compose.yml                # Postgres and the observability stack
├── vitest.config.ts                  # Unit, integration and e2e test projects
└── .env.example                      # Template for .env
```

## Current status

### Completed

- [x] Events API with validation, migrations and unit, integration and e2e tests at 100% coverage
- [x] OpenTelemetry Collector in Docker Compose
- [x] OpenTelemetry SDK instrumentation of the NestJS app (HTTP, Express, PostgreSQL)
- [x] Traces stored in Tempo and explored in Grafana
- [x] Metrics in Prometheus
- [x] Logs in Loki, carrying their trace IDs
- [x] Provisioned Grafana dashboard
- [x] Provisioned Grafana alert rules, each tested from Pending to Firing and back to Normal

### Not done yet

- [ ] SLOs (service level objectives)
- [ ] Alert notifications: no contact point is configured, so alerts are only visible in Grafana
- [ ] HTTP endpoints for tickets, ticket orders and the other entities

### Known limitations

- The API runs on the host, not in a container.
- Grafana uses its default local login, with no extra security settings.
- **API telemetry missing** fires when the app's metrics stop arriving, about 7 minutes after the app stops. It does not probe the API directly.
- The OpenTelemetry SDK is not yet shut down cleanly when the process receives a stop signal.

## Learning roadmap

**Next milestone: SLOs.** Define availability and latency objectives for the API. Then replace the threshold alerts with error-budget burn-rate alerts, and send them to a notification channel.

Possible later topics. These are not started or committed to:

- A clean OpenTelemetry SDK shutdown when the process stops.
- A direct availability check of the API, instead of relying on telemetry.
- Running the API itself in a container.
- A CI pipeline that runs the tests and validates the configuration.

## Further documentation

- [docs/observability.md](docs/observability.md): the Collector and its pipelines, Tempo, Prometheus, Loki, the dashboard queries and the alert rules, with verification notes.
- [docs/events-api.md](docs/events-api.md): the Events API contract, design decisions, testing strategy and coverage report.
- [postman/twiva-tickets-devops.postman_collection.json](postman/twiva-tickets-devops.postman_collection.json): requests and saved example responses for the Events API.
