# Slotwise manual

[English](MANUAL.md) | [Português](../pt/MANUAL.md)

This manual describes Slotwise as it stands now and what is planned. Each section marks planned items with **(planned, phase N)**. It is updated at the end of every phase.

**Current phase:** 2 of 8 (data and multi-tenancy), complete.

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

Slotwise is a multi-tenant scheduling SaaS for any business that works by appointment. The reference scenario used in the seed, tests and examples is a **medical practice**: each practice (tenant) registers its services, professionals and opening hours, patients book appointments, and an AI assistant interprets natural-language messages ("I need an appointment Friday morning") to suggest time slots and answer questions about the practice, using only information the practice registered. Automatic reminders are sent before each appointment.

**Goals**

- Prevent double booking of a professional, including under concurrent requests.
- Strict data isolation between tenants.
- Run fully offline for development and tests: the AI provider has a deterministic mock and notifications are logged.

**Non-goals**

- Payments, invoicing and marketplace features.
- Electronic health records, prescriptions or any clinical data. Slotwise stores scheduling data only.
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
| `apps/api` | Main API: auth, tenants, services, professionals, availability, appointments, reminders. | Data layer and tenant-scoped services (phase 2); no business endpoints yet |
| `apps/ai-service` | Intent extraction and grounded answers per tenant, behind a provider interface. | Health check only (phase 1) |
| PostgreSQL + pgvector | Business data, conflict constraints, knowledge-base embeddings. | Schema and migrations applied by the `migrate` job |
| Redis | Availability cache and BullMQ queues. | Running, not used yet |

### Request flow

Today, the only HTTP flow is the health check, used by Docker and CI:

```mermaid
sequenceDiagram
    participant D as Docker / CI
    participant A as API (NestJS)
    participant T as Terminus
    participant DB as PostgreSQL
    D->>A: GET /health
    A->>T: run indicators
    T->>T: heap below 512 MB
    T->>DB: SELECT 1
    T-->>A: memory_heap up, database up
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
    C->>A: "appointment Friday morning"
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
| Prisma + @prisma/adapter-pg | 7.10 | Typed client, versioned SQL migrations; Prisma 7 talks to PostgreSQL through a driver adapter. | Prisma 8 RC: not stable yet. TypeORM: weaker typing. Raw SQL only: no generated types. |
| tsx | 4 | Runs the TypeScript seed script that imports the generated client. | Node type stripping: cannot run the generated client's TypeScript as-is. |
| BullMQ | 6 **(planned, phase 5)** | Delayed jobs and retries on Redis. | Cron polling: imprecise, no retries. |
| Docker Compose / GitHub Actions | v2 / — | One-command stack and CI on every push. | — |

## 4. Folder tree

```
slotwise/
  apps/
    api/                      # NestJS API
      prisma/
        schema.prisma         # data model
        migrations/           # versioned SQL migrations
        seed.ts               # fictitious seed (two practices)
      prisma.config.ts        # Prisma CLI configuration
      src/
        config/env.ts         # environment validation
        prisma/               # PrismaService (database connection)
        common/               # pagination and database error mapping
        tenants/ users/ services/ professionals/ appointments/
        health/               # GET /health
        generated/            # Prisma client, generated, not committed
        app.module.ts
        main.ts
      test/                   # e2e and integration tests (PostgreSQL)
        support/              # fixtures and test database setup
      Dockerfile              # runtime image + "migrate" job target
    ai-service/               # FastAPI service
      app/
        config.py             # settings from AI_* variables
        routers/health.py     # GET /health
        main.py, __main__.py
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

Defined in `apps/api/prisma/schema.prisma` and created by the migrations in `apps/api/prisma/migrations/`. Every business table carries `tenant_id`, and relations between business tables use **composite foreign keys** `(tenant_id, id)`, so the database itself rejects, for example, an appointment whose professional belongs to another practice.

```mermaid
erDiagram
    TENANT ||--o{ USER : has
    TENANT ||--o{ SERVICE : offers
    TENANT ||--o{ PROFESSIONAL : employs
    PROFESSIONAL ||--o{ PROFESSIONAL_SERVICE : performs
    SERVICE ||--o{ PROFESSIONAL_SERVICE : "performed by"
    PROFESSIONAL ||--o{ WORKING_HOURS : works
    PROFESSIONAL ||--o{ AVAILABILITY_EXCEPTION : "is away"
    PROFESSIONAL ||--o{ APPOINTMENT : attends
    SERVICE ||--o{ APPOINTMENT : "booked as"
    USER ||--o{ APPOINTMENT : books

    TENANT {
        uuid id PK
        text slug UK
        text timezone
    }
    USER {
        uuid id PK
        uuid tenant_id FK
        text email
        role role
    }
    SERVICE {
        uuid id PK
        uuid tenant_id FK
        int duration_minutes
        int price_cents
    }
    PROFESSIONAL {
        uuid id PK
        uuid tenant_id FK
        text specialty
    }
    WORKING_HOURS {
        uuid tenant_id FK
        uuid professional_id FK
        smallint weekday
        smallint start_minute
        smallint end_minute
    }
    AVAILABILITY_EXCEPTION {
        uuid tenant_id FK
        uuid professional_id FK
        timestamptz starts_at
        timestamptz ends_at
    }
    APPOINTMENT {
        uuid id PK
        uuid tenant_id FK
        timestamptz starts_at
        timestamptz ends_at
        appointment_status status
    }
```

| Table | Purpose | Key rules |
|---|---|---|
| `tenants` | A business (for example, a medical practice). | `slug` unique; `timezone` defaults to `America/Sao_Paulo`. |
| `users` | A person with a role (`owner`, `staff`, `customer`) in one tenant. | E-mail unique per tenant (stored lowercase); the same e-mail can exist in two tenants. |
| `services` | What is offered, with duration and price. | Name unique per tenant; `duration_minutes > 0`; `price_cents >= 0` (money in cents, never floats). |
| `professionals` | Who performs services. | — |
| `professional_services` | Which services each professional performs. | Both sides must belong to the same tenant (composite keys). |
| `working_hours` | Weekly opening hours per professional, in the tenant's **local wall-clock time**. | `weekday` 0 (Sunday) to 6; `0 <= start_minute < end_minute <= 1440`. |
| `availability_exceptions` | Time off (holidays, vacations), in UTC. | `starts_at < ends_at`. |
| `appointments` | A time range for a professional, a service and a customer, in UTC. | `starts_at < ends_at`; status `scheduled`, `cancelled` or `completed`. The anti-overlap exclusion constraint arrives in phase 4. |

Identifiers are UUID v7 (time-ordered, index friendly). Timestamps are `timestamptz`. Deleting a tenant deletes all of its data; deleting a professional, service or customer that still has appointments is refused.

## 6. Modules and rules

**Implemented**

- `config`: validates `NODE_ENV`, `PORT`, `LOG_LEVEL` and `DATABASE_URL` at boot. An invalid value stops the process with a clear message.
- `prisma`: one shared `PrismaService` (PostgreSQL through `@prisma/adapter-pg`), closed on shutdown.
- `tenants`: create and read a tenant.
- `users`, `services`, `professionals`: tenant-scoped list (paginated), read and create; `services` also updates. Professionals can be linked to services of the same tenant.
- `appointments`: tenant-scoped list (paginated, optional filter by professional) and read. Booking arrives in phase 4.
- `health`: reports liveness, fails when the heap passes 512 MB or the database does not answer within 1 second.
- Logging: JSON logs with `Authorization`, `Cookie` and `Set-Cookie` redacted; healthcheck requests are not logged.

**Rules**

- Every service method receives `tenantId` and filters by it. There is no method that reads a business record by `id` alone.
- A record of another tenant behaves exactly like a missing one: `404 Resource not found`. This avoids revealing that an id exists elsewhere.
- Database errors are translated to generic HTTP errors: not found (404), duplicate (409), reference to a record outside the tenant (404). Internal messages never reach the caller.
- Pagination: `page` starts at 1, `pageSize` defaults to 20 and is capped at 100; invalid values fall back to the defaults. Responses carry `items`, `page`, `pageSize`, `total` and `totalPages`.

**Planned**

- HTTP endpoints for these modules, with the tenant taken from the authenticated user (phase 3).
- `auth` (phase 3), `availability` rules and booking (phase 4), `notifications` (phase 5), `ai` (phase 6).
- Rule: a professional never has two overlapping appointments, enforced by a PostgreSQL exclusion constraint and by application validation (phase 4).
- Rule: business hours are evaluated in the tenant's timezone, data is stored in UTC (phase 4).

## 7. API

**Implemented**

| Service | Method and path | Response |
|---|---|---|
| API | `GET /health` | `200 {"status":"ok","info":{"memory_heap":{"status":"up"},"database":{"status":"up"}},...}`, or `503` when a check fails |
| AI service | `GET /health` | `200 {"status":"ok","service":"ai-service","version":"0.1.0"}` |
| AI service | `GET /docs` | Interactive OpenAPI docs, disabled when `AI_ENV=production` |

**Planned:** business endpoints for tenants, users, services and professionals once authentication can identify the tenant (phase 3), booking endpoints (phase 4), `POST /interpret` (phase 6), full OpenAPI/Swagger with examples (phase 8).

## 8. Security

**Implemented**

- No secrets in the repository: `.env` is git-ignored and `.env.example` holds only local placeholders.
- Credentials are redacted from logs.
- Configuration is validated at boot.
- Containers run as non-root users (`node` and `appuser`).
- The AI service hides its interactive docs in production.
- CI runs with read-only repository permissions.
- All data in seeds, tests and examples is fictitious (LGPD). Seed e-mails use the reserved `example.com` domain.
- Tenant isolation in two layers: tenant-scoped queries in the service layer and composite foreign keys in the database. Tests prove both (see [section 10](#10-tests)).
- Records of other tenants return 404, and database error messages are never exposed.

**Planned:** argon2 password hashing, short-lived JWT with rotating refresh tokens and role checks (phase 3); rate limiting, security headers and removal of `X-Powered-By` (phase 8); prompt-injection defenses and schema-validated LLM output (phase 6).

## 9. Running locally

Requirements: Docker with Compose v2. For running outside containers: Node.js 24, pnpm 12 and uv.

```bash
cp .env.example .env
docker compose up --build                                  # migrate job runs first, then the API starts
docker compose ps -a                                       # migrate "Exited (0)", the other four "healthy"
docker compose run --rm migrate pnpm exec prisma db seed   # optional: load the two fictitious practices
```

The `migrate` service is a one-off job built from the API image's build stage. It applies pending migrations with `prisma migrate deploy` and exits; the API only starts after it succeeds.

### Environment variables

| Variable | Used by | Default | Description |
|---|---|---|---|
| `POSTGRES_USER` | postgres | `slotwise` | Database user created on first start. |
| `POSTGRES_PASSWORD` | postgres | `slotwise_local_only` | Local-only password. Use a generated secret anywhere shared. |
| `POSTGRES_DB` | postgres | `slotwise` | Database created on first start. |
| `POSTGRES_PORT` | compose | `5432` | Host port mapped to PostgreSQL. |
| `DATABASE_URL` | api, Prisma CLI, seed | built from the variables above | Connection string used **from the host** (`pnpm start:dev`, migrations, seed). Inside Compose, the API and the migrate job receive a URL that points at the `postgres` service. Required by the API. |
| `DATABASE_URL_TEST` | e2e tests | `postgresql://slotwise:slotwise_local_only@localhost:5432/slotwise_test` | Separate database for e2e tests. Migrations are applied to it before each run; it is never wiped. |
| `REDIS_PORT` | compose | `6379` | Host port mapped to Redis. |
| `NODE_ENV` | api | `production` in Compose, `development` otherwise | `development`, `test` or `production`. `development` enables pretty logs. |
| `API_PORT` | compose | `3000` | Host port mapped to the API. |
| `PORT` | api | `3000` | Port the API listens on inside the container. |
| `LOG_LEVEL` | api | `info` | `fatal`, `error`, `warn`, `info`, `debug`, `trace` or `silent`. |
| `AI_ENV` | ai-service | `development` | `development`, `test` or `production`. Production hides `/docs`. |
| `AI_LOG_LEVEL` | ai-service | `info` | `critical`, `error`, `warning`, `info` or `debug`. |
| `AI_SERVICE_PORT` | compose | `8000` | Host port mapped to the AI service. |

The API and the Prisma CLI read the repository-level `.env` when it exists; variables already set in the environment take precedence.

### Without Docker for the API

```bash
docker compose up -d postgres                     # database only
pnpm install
pnpm --filter @slotwise/api prisma:generate       # generates src/generated/prisma
pnpm --filter @slotwise/api db:deploy             # applies migrations
pnpm --filter @slotwise/api db:seed               # optional fictitious data
pnpm --filter @slotwise/api start:dev             # http://localhost:3000/health

cd apps/ai-service
uv sync
uv run python -m app                              # http://localhost:8000/health
```

When you change `schema.prisma`, create a migration with `pnpm --filter @slotwise/api db:migrate -- --name <change>` and commit the generated folder.

### Seed data

Two fictitious practices, both open Monday to Friday, 08:00 to 12:00 and 13:00 to 18:00 (São Paulo time):

| Tenant | Services | Professionals | Users |
|---|---|---|---|
| Clínica Vida Serena (`clinica-vida-serena`) | General consultation, follow-up, annual check-up | 2 general practitioners | 1 owner, 1 staff, 2 patients |
| Odonto Sorriso Claro (`odonto-sorriso-claro`) | Dental evaluation, cleaning, whitening | 2 dentists | 1 owner, 2 patients |

Each practice gets three appointments on the next Monday. Running the seed again replaces only these two tenants.

## 10. Tests

```bash
# API
pnpm --filter @slotwise/api prisma:generate
pnpm --filter @slotwise/api lint
pnpm --filter @slotwise/api format:check
pnpm --filter @slotwise/api typecheck
pnpm --filter @slotwise/api test         # unit, no database
docker compose up -d postgres
pnpm --filter @slotwise/api test:e2e     # e2e and integration, needs PostgreSQL

# AI service
cd apps/ai-service
uv run ruff check . && uv run ruff format --check .
uv run mypy
uv run pytest
```

| Suite | Tests | Covers |
|---|---|---|
| API unit | 26 | Environment validation (including `DATABASE_URL`), pagination limits, translation of database errors without leaking messages. |
| API e2e | 12 | `/health` with database; **tenant isolation**: listing, reading, updating and linking across tenants; same e-mail in two tenants; composite foreign key rejecting a mixed-tenant appointment; CHECK constraints; tenant deletion. |
| AI service | 7 | `/health`, 404, settings defaults and validation, `/docs` hidden in production. |

The e2e suite applies migrations to `DATABASE_URL_TEST` and then creates its own uniquely named tenants in every test, so it never needs to wipe the database.

CI (`.github/workflows/ci.yml`) runs the same checks on every push and pull request, with a PostgreSQL service for the e2e suite and a seed run, then builds the images and smoke-tests the Compose stack with `docker compose up --wait`.

## 11. Deployment

**(planned, phase 8)** A documented deployment guide for Render or AWS. No paid deployment happens without explicit approval. Today both services ship as multi-stage Docker images with healthchecks, ready for any container platform.

## 12. ADRs

Architecture decisions are recorded in [architecture.md](architecture.md):

- ADR-001: Monorepo with a TypeScript API and a Python AI service.
- ADR-002: Toolchain versions and test runner.
- ADR-003: Configuration validated at boot, logs without credentials.
- ADR-004: Multi-tenancy with tenant-scoped services and composite foreign keys.
- ADR-005: Time storage: UTC instants and local wall-clock opening hours.

## 13. Glossary

| Term | Meaning |
|---|---|
| Tenant | A business using Slotwise, with its own isolated data. |
| Professional | A person who performs services (physician, dentist). |
| Slot | A free time range in which a service can be booked. |
| Exclusion constraint | A PostgreSQL constraint that rejects rows whose ranges overlap. |
| Composite foreign key | A foreign key made of several columns, here `(tenant_id, id)`, which ties a reference to one tenant. |
| Migration | A versioned SQL file that changes the database schema; applied in order and never edited after release. |
| Seed | Fictitious data loaded for development and demos. |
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
| `Cannot find module '../generated/prisma/client.js'` or many type errors | The Prisma client is generated, not committed. Run `pnpm --filter @slotwise/api prisma:generate`. |
| `The datasource.url property is required` | The Prisma CLI needs `DATABASE_URL`. Copy `.env.example` to `.env` or export the variable. |
| API container never starts and `migrate` shows `Exited (1)` | A migration failed. Check `docker compose logs migrate`. |
| E2E tests fail with a connection error | PostgreSQL is not running or `DATABASE_URL_TEST` points elsewhere. Run `docker compose up -d postgres`. |
| Line-ending changes on Windows | The repository enforces LF through `.gitattributes`. Run `git add --renormalize .` if needed. |

## 15. Roadmap

- [x] Phase 1, Foundation: monorepo, Docker Compose, health checks, CI.
- [x] Phase 2, Data and multi-tenancy: Prisma schema, migrations, fictitious seed, tenant isolation tests.
- [ ] Phase 3, Authentication and authorization.
- [ ] Phase 4, Scheduling with conflict protection and availability cache.
- [ ] Phase 5, Queues and reminders.
- [ ] Phase 6, AI service `/interpret`.
- [ ] Phase 7, RAG with pgvector.
- [ ] Phase 8, Portfolio polish and deployment guide.
