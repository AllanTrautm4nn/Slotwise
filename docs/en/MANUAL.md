# Slotwise manual

[English](MANUAL.md) | [Português](../pt/MANUAL.md)

This manual describes Slotwise as it stands now and what is planned. Each section marks planned items with **(planned, phase N)**. It is updated at the end of every phase.

**Current phase:** 1 of 8 (foundation), complete.

## Contents

1. [Overview and non-goals](#1-overview-and-non-goals)
2. [Architecture](#2-architecture)
3. [Technologies](#3-technologies)
4. [Folder tree](#4-folder-tree)
5. [Data model](#5-data-model)
6. [Modules and rules](#6-modules-and-rules)
7. [API](#7-api)
8. [Security](#8-security)
9. [Running locally](#9-running-locally)
10. [Tests](#10-tests)
11. [Deployment](#11-deployment)
12. [ADRs](#12-adrs)
13. [Glossary](#13-glossary)
14. [Troubleshooting](#14-troubleshooting)
15. [Roadmap](#15-roadmap)

## 1. Overview and non-goals

Slotwise is a multi-tenant scheduling SaaS for small service businesses such as barbershops, pet shops and clinics. Each business (tenant) registers its services, professionals and opening hours. Customers book appointments, and an AI assistant interprets natural-language messages ("I want a haircut Saturday morning") to suggest time slots and answer questions about the business, using only information the business registered. Automatic reminders are sent before each appointment.

**Goals**

- Prevent double booking of a professional, including under concurrent requests.
- Strict data isolation between tenants.
- Run fully offline for development and tests: the AI provider has a deterministic mock and notifications are logged.

**Non-goals**

- Payments, invoicing and marketplace features.
- A front-end application. Slotwise is an API; clients consume it over HTTP.
- Real e-mail or WhatsApp delivery. Providers sit behind an interface and only a logging implementation is shipped.
- Free-form chat. The AI service returns structured intents and grounded answers, never open-ended conversation.

## 2. Architecture

```mermaid
flowchart LR
    client[Client apps] -->|HTTPS / JSON| api

    subgraph Slotwise
        api[API<br/>NestJS + TypeScript]
        ai[AI service<br/>FastAPI + Python]
        pg[(PostgreSQL 18<br/>+ pgvector)]
        redis[(Redis 8)]
    end

    api -->|interpret messages| ai
    api --> pg
    api -->|cache + BullMQ queues| redis
    ai -->|embeddings / similarity search| pg
    ai -.->|optional| llm[LLM provider<br/>OpenAI / Anthropic]
```

| Component | Responsibility | Status |
|---|---|---|
| `apps/api` | Main API: auth, tenants, services, professionals, availability, appointments, reminders. | Health check only (phase 1) |
| `apps/ai-service` | Intent extraction and grounded answers per tenant, behind a provider interface. | Health check only (phase 1) |
| PostgreSQL + pgvector | Business data, conflict constraints, knowledge-base embeddings. | Running, no schema yet |
| Redis | Availability cache and BullMQ queues. | Running, not used yet |

### Request flow

Today, the only flow is the health check, used by Docker and CI:

```mermaid
sequenceDiagram
    participant D as Docker / CI
    participant A as API (NestJS)
    participant T as Terminus
    D->>A: GET /health
    A->>T: run indicators
    T-->>A: memory_heap up
    A-->>D: 200 {"status":"ok", ...}
```

The booking flow through the assistant **(planned, phases 4 to 6)**:

```mermaid
sequenceDiagram
    participant C as Customer
    participant A as API
    participant AI as AI service
    participant DB as PostgreSQL
    participant Q as Redis / BullMQ
    C->>A: "haircut Saturday morning"
    A->>AI: POST /interpret (message + tenant context)
    AI-->>A: intent=book_appointment, service, date, period
    A->>DB: available slots for the period
    A-->>C: suggested slots
    C->>A: confirm slot
    A->>DB: insert appointment (exclusion constraint)
    A->>Q: schedule reminder job
    A-->>C: 201 Created
```

## 3. Technologies

| Technology | Version | Why | Alternatives discarded |
|---|---|---|---|
| Node.js | 24 LTS | Supported until April 2028, mature ecosystem. | Node 26 LTS: newer, but fewer libraries tested against it today. |
| TypeScript | ~6.0 (`strict`) | Strict typing with full typescript-eslint support. | TypeScript 7: not yet supported by typescript-eslint and the Nest CLI. |
| NestJS | 12 | Modules, dependency injection and conventions that scale to many domains. | Express or Fastify alone: more glue code for the same structure. |
| pnpm | 12 | Fast, strict workspaces for the monorepo. | npm workspaces: slower and less strict about undeclared dependencies. |
| Vitest | 4 | Native ESM (NestJS 12 is ESM-only), Jest-compatible API. | Jest: needs an experimental Node flag for ESM. |
| ESLint + typescript-eslint | 10 / 8 | Type-aware strict rules, widely known. | oxlint (Nest 12 default): faster, smaller rule set. |
| Prettier | 3 | Consistent formatting with no debate. | ESLint stylistic rules: slower and noisier. |
| pino (nestjs-pino) | 10 / 5 | Fast structured JSON logs with redaction. | Nest's default logger: plain text, no redaction. |
| @nestjs/terminus | 12 | Standard health checks, ready for DB and Redis indicators. | Hand-written endpoint: no standard format. |
| Python | 3.13 | Typed, broad library support. | Python 3.14: some tooling still catching up. |
| FastAPI + Pydantic | 0.168 / 2.14 | Typed request/response validation, automatic OpenAPI. | Flask: no built-in validation or typing. |
| uv | 0.13 | Fast installs and a lockfile for reproducible builds. | pip + requirements, Poetry: slower, weaker locking. |
| Ruff / mypy (strict) | 0.17 / 2.5 | Lint, format and type checking for Python. | flake8 + black + isort: three tools instead of one. |
| PostgreSQL + pgvector | 18 | Relational data, exclusion constraints and vectors in one database. | Separate vector DB: more infrastructure for small scale. |
| Redis | 8 | Cache and the backend for BullMQ. | RabbitMQ: queues only, no cache. |
| Prisma | 7.x **(planned, phase 2)** | Typed client and versioned migrations. | Prisma 8 RC: not stable yet. TypeORM: weaker typing. |
| BullMQ | 6 **(planned, phase 5)** | Delayed jobs and retries on Redis. | Cron polling: imprecise, no retries. |
| Docker Compose / GitHub Actions | v2 / — | One-command stack and CI on every push. | — |

## 4. Folder tree

```
slotwise/
  apps/
    api/                      # NestJS API
      src/
        config/env.ts         # environment validation
        health/               # GET /health
        app.module.ts
        main.ts
      test/                   # e2e tests (HTTP)
      Dockerfile
    ai-service/               # FastAPI service
      app/
        config.py             # settings from AI_* variables
        routers/health.py     # GET /health
        main.py
      tests/
      pyproject.toml, uv.lock
      Dockerfile
  packages/shared/            # shared TypeScript contracts (empty until needed)
  docs/
    en/  MANUAL.md, architecture.md, build-in-public/
    pt/  MANUAL.md, architecture.md, build-in-public/
  .github/workflows/ci.yml
  docker-compose.yml
  .env.example
  README.md, README.pt-BR.md
```

## 5. Data model

**(planned, phase 2)** No tables exist yet. The planned model, where every business table carries `tenantId`:

```mermaid
erDiagram
    TENANT ||--o{ USER : has
    TENANT ||--o{ SERVICE : offers
    TENANT ||--o{ PROFESSIONAL : employs
    PROFESSIONAL ||--o{ AVAILABILITY : works
    PROFESSIONAL ||--o{ APPOINTMENT : attends
    SERVICE ||--o{ APPOINTMENT : "booked as"
    USER ||--o{ APPOINTMENT : books
```

- `tenant`: a business (barbershop, pet shop).
- `user`: a person with a role (`owner`, `staff`, `customer`) inside one tenant.
- `service`: what is offered, with duration and price.
- `professional`: who performs services.
- `availability`: weekly opening hours and exceptions (holidays, days off).
- `appointment`: a time range for a professional, service and customer. Stored in UTC.

## 6. Modules and rules

**Implemented**

- `config`: validates `NODE_ENV`, `PORT` and `LOG_LEVEL` at boot. An invalid value stops the process with a clear message.
- `health`: reports liveness and fails when the heap passes 512 MB.
- Logging: JSON logs with `Authorization`, `Cookie` and `Set-Cookie` redacted; healthcheck requests are not logged.

**Planned**

- `tenants`, `users` (phase 2), `auth` (phase 3), `services`, `professionals`, `availability`, `appointments` (phase 4), `notifications` (phase 5), `ai` (phase 6).
- Rule: a professional never has two overlapping appointments, enforced by a PostgreSQL exclusion constraint and by application validation (phase 4).
- Rule: business hours are evaluated in `America/Sao_Paulo`, data is stored in UTC (phase 4).
- Rule: every query is scoped by `tenantId` (phase 2).

## 7. API

**Implemented**

| Service | Method and path | Response |
|---|---|---|
| API | `GET /health` | `200 {"status":"ok","info":{"memory_heap":{"status":"up"}},...}`, or `503` when unhealthy |
| AI service | `GET /health` | `200 {"status":"ok","service":"ai-service","version":"0.1.0"}` |
| AI service | `GET /docs` | Interactive OpenAPI docs, disabled when `AI_ENV=production` |

**Planned:** full OpenAPI/Swagger for the main API with examples (phase 8), auth endpoints (phase 3), booking endpoints (phase 4), `POST /interpret` (phase 6).

## 8. Security

**Implemented**

- No secrets in the repository: `.env` is git-ignored and `.env.example` holds only local placeholders.
- Credentials are redacted from logs.
- Configuration is validated at boot.
- Containers run as non-root users (`node` and `appuser`).
- The AI service hides its interactive docs in production.
- CI runs with read-only repository permissions.
- All data in seeds, tests and examples is fictitious (LGPD).

**Planned:** argon2 password hashing, short-lived JWT with rotating refresh tokens and role checks (phase 3); rate limiting, security headers and removal of `X-Powered-By` (phase 8); prompt-injection defenses and schema-validated LLM output (phase 6).

## 9. Running locally

Requirements: Docker with Compose v2. For running outside containers: Node.js 24, pnpm 12 and uv.

```bash
cp .env.example .env
docker compose up --build
docker compose ps     # all four services should be "healthy"
```

### Environment variables

| Variable | Used by | Default | Description |
|---|---|---|---|
| `POSTGRES_USER` | postgres | `slotwise` | Database user created on first start. |
| `POSTGRES_PASSWORD` | postgres | `slotwise_local_only` | Local-only password. Use a generated secret anywhere shared. |
| `POSTGRES_DB` | postgres | `slotwise` | Database created on first start. |
| `POSTGRES_PORT` | compose | `5432` | Host port mapped to PostgreSQL. |
| `REDIS_PORT` | compose | `6379` | Host port mapped to Redis. |
| `NODE_ENV` | api | `production` in Compose, `development` otherwise | `development`, `test` or `production`. `development` enables pretty logs. |
| `API_PORT` | compose | `3000` | Host port mapped to the API. |
| `PORT` | api | `3000` | Port the API listens on inside the container. |
| `LOG_LEVEL` | api | `info` | `fatal`, `error`, `warn`, `info`, `debug`, `trace` or `silent`. |
| `AI_ENV` | ai-service | `development` | `development`, `test` or `production`. Production hides `/docs`. |
| `AI_LOG_LEVEL` | ai-service | `info` | `critical`, `error`, `warning`, `info` or `debug`. |
| `AI_SERVICE_PORT` | compose | `8000` | Host port mapped to the AI service. |

### Without Docker

```bash
pnpm install
pnpm --filter @slotwise/api start:dev        # http://localhost:3000/health

cd apps/ai-service
uv sync
uv run uvicorn app.main:app --reload          # http://localhost:8000/health
```

## 10. Tests

```bash
# API
pnpm --filter @slotwise/api lint
pnpm --filter @slotwise/api format:check
pnpm --filter @slotwise/api typecheck
pnpm --filter @slotwise/api test         # unit
pnpm --filter @slotwise/api test:e2e     # HTTP end-to-end

# AI service
cd apps/ai-service
uv run ruff check . && uv run ruff format --check .
uv run mypy
uv run pytest
```

| Suite | Tests | Covers |
|---|---|---|
| API unit | 8 | Environment validation: defaults, valid values, invalid ports and enums. |
| API e2e | 2 | `/health` returns `ok`; unknown routes return 404. |
| AI service | 7 | `/health`, 404, settings defaults and validation, `/docs` hidden in production. |

CI (`.github/workflows/ci.yml`) runs the same checks on every push and pull request, then builds the images and smoke-tests the Compose stack with `docker compose up --wait`.

## 11. Deployment

**(planned, phase 8)** A documented deployment guide for Render or AWS. No paid deployment happens without explicit approval. Today both services ship as multi-stage Docker images with healthchecks, ready for any container platform.

## 12. ADRs

Architecture decisions are recorded in [architecture.md](architecture.md):

- ADR-001: Monorepo with a TypeScript API and a Python AI service.
- ADR-002: Toolchain versions and test runner.
- ADR-003: Configuration validated at boot, logs without credentials.

## 13. Glossary

| Term | Meaning |
|---|---|
| Tenant | A business using Slotwise, with its own isolated data. |
| Professional | A person who performs services (barber, groomer). |
| Slot | A free time range in which a service can be booked. |
| Exclusion constraint | A PostgreSQL constraint that rejects rows whose ranges overlap. |
| Healthcheck | An endpoint or command that tells the orchestrator whether a service is working. |
| RAG | Retrieval-augmented generation: answers built only from retrieved business text. |
| ADR | Architecture Decision Record. |
| ESM | ECMAScript modules, the standard JavaScript module system. |

## 14. Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `port is already allocated` on `docker compose up` | Another process uses 3000, 8000, 5432 or 6379. Change `API_PORT`, `AI_SERVICE_PORT`, `POSTGRES_PORT` or `REDIS_PORT` in `.env`. |
| API container exits with `PORT must be an integer...` or `... must be one of` | An invalid value in `.env`. Fix it using the table in [section 9](#9-running-locally). |
| `docker compose ps` shows `starting` for a long time | First start of PostgreSQL initializes the volume. Wait, or check `docker compose logs postgres`. |
| `pnpm: command not found` | Install pnpm 12: `npm install -g pnpm@12`. |
| Line-ending changes on Windows | The repository enforces LF through `.gitattributes`. Run `git add --renormalize .` if needed. |

## 15. Roadmap

- [x] Phase 1, Foundation: monorepo, Docker Compose, health checks, CI.
- [ ] Phase 2, Data and multi-tenancy.
- [ ] Phase 3, Authentication and authorization.
- [ ] Phase 4, Scheduling with conflict protection and availability cache.
- [ ] Phase 5, Queues and reminders.
- [ ] Phase 6, AI service `/interpret`.
- [ ] Phase 7, RAG with pgvector.
- [ ] Phase 8, Portfolio polish and deployment guide.
