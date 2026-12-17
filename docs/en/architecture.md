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

## Planned ADRs

- Multi-tenancy strategy (`tenantId` on every business table, enforced in the service layer) — phase 2.
- Scheduling conflicts (PostgreSQL exclusion constraint on time ranges plus application validation) — phase 4.
- Timezones (store UTC, apply business rules in `America/Sao_Paulo`) — phase 4.
- Queues and reminders (BullMQ, provider interface) — phase 5.
- AI provider abstraction (deterministic mock by default, real provider opt-in) — phase 6.
