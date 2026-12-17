# Episódio 01: Fundação

[English](../../en/build-in-public/episodio-01-fundacao.md) | [Português](episodio-01-fundacao.md)

## O problema da fase

Antes de qualquer regra de negócio, o Slotwise precisa de uma base que não atrapalhe depois: um monorepo com dois serviços em linguagens diferentes (NestJS e FastAPI), PostgreSQL com pgvector e Redis subindo com um comando, e um CI que barra código quebrado desde o primeiro commit.

## A decisão técnica e por quê

- **Monorepo com pnpm (TypeScript) e uv (Python).** Cada lado usa a ferramenta mais forte do seu ecossistema, com lockfile próprio, mas tudo vive num repositório, num `docker-compose.yml` e num pipeline de CI.
- **Versões escolhidas por compatibilidade, não pela mais nova.** O TypeScript 7 já saiu, mas o typescript-eslint só suporta até a 6.0. Fiquei na 6.0 para manter o lint estrito com regras baseadas em tipos.
- **Vitest em vez de Jest.** O NestJS 12 publica pacotes só em ESM. O Vitest roda ESM de forma nativa e tem a mesma API do Jest (`describe`, `it`, `expect`).
- **Falhar cedo.** Os dois serviços validam as variáveis de ambiente na subida. Configuração inválida derruba o container na hora, não às 3h da manhã.
- **Healthcheck em todos os containers.** O `docker compose up --wait` só termina quando API, serviço de IA, Postgres e Redis estão `healthy`, e o CI usa isso como smoke test.

```mermaid
flowchart LR
    ci[GitHub Actions] --> api_job[API: lint, typecheck, testes, build]
    ci --> ai_job[AI service: ruff, mypy, pytest]
    api_job --> smoke[Compose smoke test]
    ai_job --> smoke
    smoke -->|/health| api[api]
    smoke -->|/health| ai[ai-service]
```

Trecho da validação de ambiente da API (`apps/api/src/config/env.ts`):

```ts
export function validateEnv(raw: Record<string, unknown>): Env {
  return {
    NODE_ENV: oneOf('NODE_ENV', raw.NODE_ENV, NODE_ENVS, 'development'),
    PORT: port(raw.PORT, 3000),
    LOG_LEVEL: oneOf('LOG_LEVEL', raw.LOG_LEVEL, LOG_LEVELS, 'info'),
  };
}
```

## Dificuldades reais e como foram resolvidas

1. **O scaffold do NestJS 12 não era o que eu esperava.** O `nest new` gerou um projeto ESM com Vitest e oxlint, e já ligado a um serviço externo de telemetria (`@nestjs/observe`). A especificação pedia Jest e ESLint. Mantive o ESLint, troquei o Jest pelo Vitest (o Jest ainda precisa de flag experimental do Node para ESM) e removi a telemetria externa, que ninguém pediu.
2. **"Latest" nem sempre é estável.** O TypeScript 7 quebraria o typescript-eslint, e a tag `latest` do Prisma no npm aponta para uma release candidate (8.0 RC). Fixei o TypeScript em `~6.0` e registrei que o Prisma entra na Fase 2 na versão 7.x estável.
3. **Regra estrita do ESLint contra a API do Nest.** A regra `no-unsafe-class-instance-assignment` acusou erro em `NestFactory.create(AppModule, { bufferLogs: true })`, porque o Nest tipa as opções como classe mas documenta objeto literal. Desliguei só essa regra, com o motivo comentado na configuração.
4. **Aviso de depreciação no pytest.** O `TestClient` do Starlette passou a avisar que o `httpx` está depreciado em favor do `httpx2`. Troquei a dependência e configurei o pytest para tratar avisos como erro, para a próxima depreciação aparecer no CI e não passar despercebida.
5. **Logs afogados por healthcheck.** Com o Compose rodando, o log da API virou uma linha de `/health` a cada 10 segundos. Configurei o pino para ignorar essa rota, e o tráfego real voltou a aparecer. No serviço de IA, o mesmo motivo levou a desligar o access log do uvicorn.
6. **Configuração que ninguém lia.** Na revisão antes de entregar, percebi que o serviço de IA validava `AI_PORT` e `AI_LOG_LEVEL`, mas o container subia o uvicorn com valores fixos, ignorando as duas. Removi `AI_PORT` (a porta do container é fixa em 8000, e o mapeamento no host fica no Compose) e criei um `python -m app` que repassa o `AI_LOG_LEVEL` validado ao uvicorn.

## Resultado

- API: 8 testes unitários e 2 e2e passando. Lint, format check, typecheck e build limpos.
- AI service: 7 testes passando. Ruff e mypy (strict) limpos.
- `docker compose up` com os 4 serviços `healthy` e a extensão `vector` disponível no Postgres.

## Rascunho de post para o LinkedIn

> A versão "latest" de uma ferramenta quase quebrou meu projeto antes da primeira linha de regra de negócio.
>
> Comecei a construir em público o Slotwise, um SaaS de agendamento multi-tenant para negócios com hora marcada. O cenário de referência é um consultório: o paciente escreve "quero uma consulta sexta de manhã" e um assistente de IA sugere os horários livres.
>
> Episódio 1 é a fundação: monorepo com NestJS (TypeScript) e FastAPI (Python), PostgreSQL com pgvector, Redis, Docker Compose com healthcheck em tudo e CI rodando lint, typecheck e testes a cada push.
>
> O que aprendi nessa fase:
> • O TypeScript 7 já saiu, mas o typescript-eslint ainda não suporta. Fiquei na 6.0.
> • A tag "latest" do Prisma no npm aponta para uma release candidate.
> • O NestJS 12 é só ESM, e por isso troquei Jest por Vitest.
> • O scaffold oficial já vinha ligado a um serviço externo de telemetria. Removi.
>
> Escolher versão por compatibilidade, e não pela mais nova, é decisão de arquitetura, não detalhe.
>
> Próximo episódio: modelagem de dados e isolamento entre tenants, com testes provando que um consultório não enxerga a agenda nem os pacientes do outro.
>
> Você fixa versões no seu projeto ou vive no "latest"?
