# Episode 01: Foundation

[English](episodio-01-fundacao.md) | [Português](../../pt/build-in-public/episodio-01-fundacao.md)

## The problem of this phase

Before any business rule, Slotwise needs a base that will not get in the way later: a monorepo with two services in different languages (NestJS and FastAPI), PostgreSQL with pgvector and Redis starting with one command, and a CI pipeline that blocks broken code from the first commit.

## The technical decision and why

- **Monorepo with pnpm (TypeScript) and uv (Python).** Each side uses the strongest tool in its ecosystem, with its own lockfile, but everything lives in one repository, one `docker-compose.yml` and one CI pipeline.
- **Versions chosen for compatibility, not novelty.** TypeScript 7 is out, but typescript-eslint only supports up to 6.0. I stayed on 6.0 to keep strict, type-aware linting.
- **Vitest instead of Jest.** NestJS 12 publishes ESM-only packages. Vitest runs ESM natively and has the same API as Jest (`describe`, `it`, `expect`).
- **Fail early.** Both services validate environment variables on startup. Invalid configuration brings the container down immediately, not at 3 a.m.
- **A healthcheck on every container.** `docker compose up --wait` only returns when the API, the AI service, Postgres and Redis are `healthy`, and CI uses that as a smoke test.

```mermaid
flowchart LR
    ci[GitHub Actions] --> api_job[API: lint, typecheck, tests, build]
    ci --> ai_job[AI service: ruff, mypy, pytest]
    api_job --> smoke[Compose smoke test]
    ai_job --> smoke
    smoke -->|/health| api[api]
    smoke -->|/health| ai[ai-service]
```

Excerpt of the API environment validation (`apps/api/src/config/env.ts`):

```ts
export function validateEnv(raw: Record<string, unknown>): Env {
  return {
    NODE_ENV: oneOf('NODE_ENV', raw.NODE_ENV, NODE_ENVS, 'development'),
    PORT: port(raw.PORT, 3000),
    LOG_LEVEL: oneOf('LOG_LEVEL', raw.LOG_LEVEL, LOG_LEVELS, 'info'),
  };
}
```

## Real difficulties and how they were solved

1. **The NestJS 12 scaffold was not what I expected.** `nest new` generated an ESM project with Vitest and oxlint, already wired to an external telemetry service (`@nestjs/observe`). The specification asked for Jest and ESLint. I kept ESLint, replaced Jest with Vitest (Jest still needs an experimental Node flag for ESM) and removed the external telemetry nobody asked for.
2. **"Latest" is not always stable.** TypeScript 7 would break typescript-eslint, and Prisma's `latest` tag on npm points to a release candidate (8.0 RC). I pinned TypeScript to `~6.0` and recorded that Prisma comes in phase 2 on the stable 7.x line.
3. **A strict ESLint rule against the Nest API.** The `no-unsafe-class-instance-assignment` rule flagged `NestFactory.create(AppModule, { bufferLogs: true })`, because Nest types the options as a class but documents plain object literals. I turned off only that rule, with the reason commented in the config.
4. **A deprecation warning in pytest.** Starlette's `TestClient` started warning that `httpx` is deprecated in favor of `httpx2`. I switched the dependency and made pytest treat warnings as errors, so the next deprecation shows up in CI instead of going unnoticed.
5. **Logs drowned by healthchecks.** With Compose running, the API log became one `/health` line every 10 seconds. I configured pino to ignore that route, and real traffic became visible again. For the same reason, the AI service runs uvicorn without the access log.
6. **Configuration nobody read.** During the review before delivery, I noticed the AI service validated `AI_PORT` and `AI_LOG_LEVEL`, but the container started uvicorn with fixed values, ignoring both. I removed `AI_PORT` (the container port is fixed at 8000, and the host mapping lives in Compose) and added `python -m app`, which passes the validated `AI_LOG_LEVEL` to uvicorn.

## Result

- API: 8 unit tests and 2 e2e tests passing. Lint, format check, typecheck and build clean.
- AI service: 7 tests passing. Ruff and mypy (strict) clean.
- `docker compose up` with all 4 services `healthy` and the `vector` extension available in Postgres.

## LinkedIn post draft

> The "latest" version of a tool almost broke my project before the first line of business logic.
>
> I started building Slotwise in public: a multi-tenant scheduling SaaS for businesses that work by appointment. The reference scenario is a medical practice: the patient writes "I need an appointment Friday morning" and an AI assistant suggests the free slots.
>
> Episode 1 is the foundation: a monorepo with NestJS (TypeScript) and FastAPI (Python), PostgreSQL with pgvector, Redis, Docker Compose with healthchecks everywhere, and CI running lint, typecheck and tests on every push.
>
> What I learned in this phase:
> • TypeScript 7 is out, but typescript-eslint does not support it yet. I stayed on 6.0.
> • Prisma's "latest" tag on npm points to a release candidate.
> • NestJS 12 is ESM-only, so I swapped Jest for Vitest.
> • The official scaffold came wired to an external telemetry service. I removed it.
>
> Choosing versions for compatibility, not novelty, is an architecture decision, not a detail.
>
> Next episode: data modeling and tenant isolation, with tests proving one practice cannot see another's schedule or patients.
>
> Do you pin versions in your projects or live on "latest"?
