# Slotwise

**English** | [Português](README.pt-BR.md)

> Multi-tenant scheduling SaaS for any business that works by appointment, with an AI assistant that turns messages like *"I need an appointment Friday morning"* into bookable time slots. The reference scenario is a medical practice.

![Node](https://img.shields.io/badge/node-24%20LTS-339933) ![TypeScript](https://img.shields.io/badge/typescript-6.0%20strict-3178C6) ![Python](https://img.shields.io/badge/python-3.13-3776AB) ![Docker](https://img.shields.io/badge/docker-compose-2496ED)

Slotwise is a portfolio project built in public, phase by phase, with production-grade practices: strict typing, automated tests, containerized services and CI on every push.

**Status:** phase 2 of 8 (data and multi-tenancy) is complete. See the [roadmap](#roadmap).

The full documentation is in the **[manual](docs/en/MANUAL.md)**.

## The problem

Small practices and service businesses still book appointments through WhatsApp messages and paper notebooks. That leads to double bookings, no-shows and staff answering the same questions all day. Slotwise gives each business (tenant) its own catalog of services, professionals and opening hours, prevents scheduling conflicts at the database level, sends automatic reminders, and offers an AI assistant that understands natural language and answers questions grounded only in the business's own information.

## Architecture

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

| Component | Responsibility |
|---|---|
| `apps/api` | Main API: auth, tenants, services, professionals, availability, appointments, reminders. |
| `apps/ai-service` | Intent extraction from natural language and grounded answers per tenant, behind a provider interface with a deterministic mock. |
| PostgreSQL + pgvector | Business data, conflict-proof scheduling constraints, knowledge-base embeddings. |
| Redis | Availability cache and BullMQ job queues for reminders. |

Request flows, data model and module rules are in the [manual](docs/en/MANUAL.md#2-architecture).

## Tech stack

| Area | Choice |
|---|---|
| Main API | Node.js 24 LTS, NestJS 12, TypeScript 6 (`strict`), Prisma 7, pino logs, Terminus health checks |
| AI service | Python 3.13, FastAPI, Pydantic v2, uv |
| Data | PostgreSQL 18 with pgvector, Redis 8 |
| Quality | ESLint (typescript-eslint strict) + Prettier, Ruff + mypy (strict), Vitest, pytest |
| Delivery | Docker multi-stage images, Docker Compose, GitHub Actions |

Versions, reasons and discarded alternatives: [manual, section 3](docs/en/MANUAL.md#3-technologies).

## Running locally

Requirements: Docker with Compose v2. For development outside containers: Node.js 24, pnpm 12 and [uv](https://docs.astral.sh/uv/).

```bash
cp .env.example .env          # local placeholders only, never real secrets
docker compose up --build     # migrations, api, ai-service, postgres (pgvector) and redis
docker compose run --rm migrate pnpm exec prisma db seed   # optional: two fictitious practices
```

| Service | URL |
|---|---|
| API health | http://localhost:3000/health |
| AI service health | http://localhost:8000/health |
| AI service docs (non-production) | http://localhost:8000/docs |

Every container has a healthcheck; `docker compose ps -a` should show the `migrate` job as `Exited (0)` and the other four as `healthy`. Each environment variable is explained in the [manual](docs/en/MANUAL.md#9-running-locally).

## Running the tests

```bash
# API
pnpm install
pnpm --filter @slotwise/api prisma:generate
pnpm --filter @slotwise/api lint
pnpm --filter @slotwise/api typecheck
pnpm --filter @slotwise/api test       # unit
docker compose up -d postgres
pnpm --filter @slotwise/api test:e2e   # end-to-end and tenant isolation (PostgreSQL)

# AI service
cd apps/ai-service
uv sync
uv run ruff check . && uv run ruff format --check .
uv run mypy
uv run pytest
```

CI runs all of the above on every push and pull request, with a PostgreSQL service for the e2e suite, then builds the Docker images and smoke-tests the full Compose stack.

## Technical decisions

- **Monorepo, two languages.** TypeScript for the transactional core, Python for the AI service, where the LLM and embeddings ecosystem is strongest. They talk over a small, schema-validated HTTP contract.
- **Vitest instead of Jest.** NestJS 12 ships ESM-only packages; Vitest runs ESM natively with a Jest-compatible API, while Jest still needs an experimental Node flag for ESM.
- **TypeScript 6.0, not 7.** TypeScript 7 is out, but typescript-eslint and the Nest CLI support up to 6.0, and strict linting matters more here than the newest compiler.
- **Tenant isolation in two layers.** Every query is scoped by `tenantId` in the service layer, and composite foreign keys `(tenant_id, id)` make the database reject any record that mixes two tenants. Tests prove both.
- **UTC instants, local opening hours.** Appointments are stored in UTC; weekly opening hours are local wall-clock rules interpreted in the tenant's timezone.
- **Fail fast on configuration.** Both services validate environment variables at boot and refuse to start with invalid values.
- **No secrets in logs.** Authorization headers and cookies are redacted by the logger from day one.

Full records: [architecture decisions](docs/en/architecture.md).

## Roadmap

- [x] **Phase 1, Foundation:** monorepo, Docker Compose, health checks, CI.
- [x] **Phase 2, Data and multi-tenancy:** Prisma schema, migrations, fictitious seed, tenant isolation tests.
- [ ] **Phase 3, Auth:** sign-up/login, JWT access + rotating refresh tokens, roles (`owner`, `staff`, `customer`).
- [ ] **Phase 4, Scheduling:** availability, booking/cancellation, exclusion constraint against double booking with a concurrency test, Redis cache.
- [ ] **Phase 5, Queues and reminders:** BullMQ reminder jobs behind a notification provider interface.
- [ ] **Phase 6, AI service:** `POST /interpret` with a deterministic mock and an optional real LLM provider.
- [ ] **Phase 7, RAG:** per-tenant knowledge base with pgvector and grounded answers.
- [ ] **Phase 8, Portfolio polish:** complete OpenAPI docs, metrics, security review, deployment guide.

## Build in public

Each phase is documented as an episode: the problem, the decision, a real difficulty and how it was solved. See [docs/en/build-in-public](docs/en/build-in-public/).

## Data and privacy

All data in this repository (seeds, tests, examples) is fictitious, and Slotwise stores scheduling data only, never clinical records. No real person or business data is used.
