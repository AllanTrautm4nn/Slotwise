# Architecture decisions

[English](architecture.md) | [Português](../pt/architecture.md)

Short ADRs (Architecture Decision Records). Each one states the context, the decision and its consequences. New ADRs are added as the phases introduce the decisions listed under "Planned".

## ADR-001: Monorepo with a TypeScript API and a Python AI service

**Status:** accepted (phase 1)

**Context.** The product has a transactional core (tenants, scheduling, reminders) and an AI part (intent extraction, RAG). The best ecosystems for each differ: NestJS/TypeScript for a structured, typed API; Python for LLM SDKs, embeddings and evaluation tooling.

**Decision.** One repository with `apps/api` (NestJS) and `apps/ai-service` (FastAPI). pnpm workspaces manage the TypeScript side; uv manages the Python side with its own lockfile. The services communicate over HTTP with schema-validated payloads. `packages/shared` is reserved for TypeScript contracts and stays empty until a second consumer exists.

**Consequences.** One CI pipeline and one Compose file run everything, and a change that spans both services lands in a single commit. Two toolchains must be kept up to date, and the HTTP contract must be validated on both sides (class-validator/zod in the API, Pydantic in the AI service).

## ADR-002: Toolchain versions and test runner

**Status:** accepted (phase 1)

**Context.** In December 2026, NestJS 12 publishes ESM-only packages and its CLI scaffolds projects with Vitest and oxlint. TypeScript 7 is the latest release, but typescript-eslint supports TypeScript below 6.1. The `latest` tag of Prisma on npm points to an 8.0 release candidate.

**Decision.**
- Node.js 24 LTS and TypeScript `~6.0`, so ESLint with `typescript-eslint` strict type-checked rules keeps working.
- ESLint + Prettier instead of oxlint, for the strict type-aware rule set and wide recognition.
- Vitest instead of Jest for the API: native ESM, Jest-compatible API, the NestJS 12 default.
- Prisma 7.x stable from phase 2 onwards, not the 8.0 release candidate.
- Python 3.13 with uv, Ruff and mypy in strict mode.

**Consequences.** The stack stays on versions with stable tooling support. Upgrading to TypeScript 7 is a separate, deliberate step once typescript-eslint supports it.

## ADR-003: Configuration validated at boot, logs without credentials

**Status:** accepted (phase 1)

**Context.** Misconfigured containers that start anyway fail later and in confusing ways. Logs are a common place for tokens and personal data to leak (LGPD).

**Decision.** Both services parse and validate environment variables at startup and exit on invalid values (`validateEnv` in the API, `pydantic-settings` in the AI service). The API uses structured JSON logs (pino) with `Authorization`, `Cookie` and `Set-Cookie` redacted. Healthcheck probes are not logged in either service, to keep real traffic visible.

**Consequences.** New settings must be added to the validator, to `.env.example`, to the manual in both languages and to the tests. Any future log field that can carry personal data must be added to the redaction list.

## ADR-004: Multi-tenancy with tenant-scoped services and composite foreign keys

**Status:** accepted (phase 2)

**Context.** All practices share one database. A single missing `WHERE tenant_id = ...`, or an id taken from another tenant and passed into a create, would expose or corrupt another practice's schedule. The options were a database per tenant, a schema per tenant, PostgreSQL row-level security, or a shared schema with a `tenant_id` column.

**Decision.** Shared schema with `tenant_id` on every business table, enforced in two layers:
- **Service layer:** every service method takes `tenantId` and uses it in the query (`tenantId_id` compound lookups, `where: { tenantId }` on lists). A record of another tenant is reported as `404`, the same as a missing one.
- **Database:** each business table has a unique `(tenant_id, id)`, and relations reference it with composite foreign keys. An appointment can only point to a professional, service and customer of its own tenant, even if application code is wrong.

**Consequences.** One database and one migration path for all tenants, with isolation proven by tests on both layers. Tables carry a redundant `tenant_id`, and nested Prisma writes inherit it from the parent record. Row-level security stays an option for defense in depth once requests carry an authenticated tenant (phase 3).

## ADR-005: Time storage: UTC instants and local wall-clock opening hours

**Status:** accepted (phase 2); business-rule evaluation in phase 4

**Context.** Appointments are instants in time; opening hours are a local rule ("opens at 08:00"), which must stay at 08:00 regardless of UTC offset changes.

**Decision.** Appointments and availability exceptions are `timestamptz` and always written in UTC. Weekly working hours are stored as weekday plus minutes since local midnight, interpreted in the tenant's IANA timezone (`tenants.timezone`, default `America/Sao_Paulo`).

**Consequences.** Instants are unambiguous and sortable; opening hours survive offset changes. Phase 4 must convert between the two using the tenant's timezone, with tests around day boundaries. The seed uses a fixed `-03:00` offset, which is correct for São Paulo today but is replaced by timezone-aware code in phase 4.

## Planned ADRs

- Scheduling conflicts (PostgreSQL exclusion constraint on time ranges plus application validation) — phase 4.
- Queues and reminders (BullMQ, provider interface) — phase 5.
- AI provider abstraction (deterministic mock by default, real provider opt-in) — phase 6.
