# Slotwise

[English](README.md) | **Português**

> SaaS de agendamento multi-tenant para qualquer negócio com hora marcada, com um assistente de IA que transforma mensagens como *"quero uma consulta sexta de manhã"* em horários disponíveis para agendar. O cenário de referência é um consultório.

![Node](https://img.shields.io/badge/node-24%20LTS-339933) ![TypeScript](https://img.shields.io/badge/typescript-6.0%20strict-3178C6) ![Python](https://img.shields.io/badge/python-3.13-3776AB) ![Docker](https://img.shields.io/badge/docker-compose-2496ED)

O Slotwise é um projeto de portfólio construído em público, fase a fase, com práticas de produção: tipagem estrita, testes automatizados, serviços em containers e CI a cada push.

**Situação:** a fase 2 de 8 (dados e multi-tenancy) está concluída. Veja o [roadmap](#roadmap).

A documentação completa está no **[manual](docs/pt/MANUAL.md)**.

## O problema

Consultórios e pequenos negócios de serviço ainda marcam horários por mensagem de WhatsApp e caderno de papel. Isso gera agendamentos duplicados, faltas e equipes respondendo as mesmas perguntas o dia todo. O Slotwise dá a cada negócio (tenant) seu próprio catálogo de serviços, profissionais e horários de funcionamento, impede conflitos de horário no nível do banco de dados, envia lembretes automáticos e oferece um assistente de IA que entende linguagem natural e responde perguntas usando apenas as informações do próprio negócio.

## Arquitetura

```mermaid
flowchart LR
    client[Aplicações cliente] -->|HTTPS / JSON| api

    subgraph Slotwise
        api[API<br/>NestJS + TypeScript]
        ai[Serviço de IA<br/>FastAPI + Python]
        pg[(PostgreSQL 18<br/>+ pgvector)]
        redis[(Redis 8)]
    end

    api -->|interpreta mensagens| ai
    api --> pg
    api -->|cache + filas BullMQ| redis
    ai -->|embeddings / busca por similaridade| pg
    ai -.->|opcional| llm[Provedor de LLM<br/>OpenAI / Anthropic]
```

| Componente | Responsabilidade |
|---|---|
| `apps/api` | API principal: autenticação, tenants, serviços, profissionais, disponibilidade, agendamentos, lembretes. |
| `apps/ai-service` | Extração de intenção a partir de linguagem natural e respostas fundamentadas por tenant, atrás de uma interface de provedor com mock determinístico. |
| PostgreSQL + pgvector | Dados do negócio, constraints que impedem conflito de horário, embeddings da base de conhecimento. |
| Redis | Cache de disponibilidade e filas BullMQ para lembretes. |

Fluxos de requisição, modelo de dados e regras dos módulos estão no [manual](docs/pt/MANUAL.md#2-arquitetura).

## Stack

| Área | Escolha |
|---|---|
| API principal | Node.js 24 LTS, NestJS 12, TypeScript 6 (`strict`), Prisma 7, logs com pino, health checks com Terminus |
| Serviço de IA | Python 3.13, FastAPI, Pydantic v2, uv |
| Dados | PostgreSQL 18 com pgvector, Redis 8 |
| Qualidade | ESLint (typescript-eslint strict) + Prettier, Ruff + mypy (strict), Vitest, pytest |
| Entrega | Imagens Docker multi-stage, Docker Compose, GitHub Actions |

Versões, motivos e alternativas descartadas: [manual, seção 3](docs/pt/MANUAL.md#3-tecnologias).

## Como rodar localmente

Requisitos: Docker com Compose v2. Para desenvolver fora dos containers: Node.js 24, pnpm 12 e [uv](https://docs.astral.sh/uv/).

```bash
cp .env.example .env          # só valores locais de exemplo, nunca segredos reais
docker compose up --build     # migrations, api, ai-service, postgres (pgvector) e redis
docker compose run --rm migrate pnpm exec prisma db seed   # opcional: dois consultórios fictícios
```

| Serviço | URL |
|---|---|
| Health da API | http://localhost:3000/health |
| Health do serviço de IA | http://localhost:8000/health |
| Docs do serviço de IA (fora de produção) | http://localhost:8000/docs |

Todo container tem healthcheck; o `docker compose ps -a` deve mostrar o job `migrate` como `Exited (0)` e os outros quatro como `healthy`. Cada variável de ambiente está explicada no [manual](docs/pt/MANUAL.md#9-como-rodar).

## Como rodar os testes

```bash
# API
pnpm install
pnpm --filter @slotwise/api prisma:generate
pnpm --filter @slotwise/api lint
pnpm --filter @slotwise/api typecheck
pnpm --filter @slotwise/api test       # unitários
docker compose up -d postgres
pnpm --filter @slotwise/api test:e2e   # ponta a ponta e isolamento entre tenants (PostgreSQL)

# Serviço de IA
cd apps/ai-service
uv sync
uv run ruff check . && uv run ruff format --check .
uv run mypy
uv run pytest
```

O CI roda tudo isso a cada push e pull request, com um PostgreSQL de serviço para a suíte e2e, depois constrói as imagens Docker e faz um smoke test da stack completa no Compose.

## Decisões técnicas

- **Monorepo, duas linguagens.** TypeScript para o núcleo transacional, Python para o serviço de IA, onde o ecossistema de LLM e embeddings é mais forte. Os dois conversam por um contrato HTTP pequeno e validado por schema.
- **Vitest em vez de Jest.** O NestJS 12 publica pacotes só em ESM; o Vitest roda ESM nativamente com API compatível com Jest, enquanto o Jest ainda precisa de flag experimental do Node para ESM.
- **TypeScript 6.0, não 7.** O TypeScript 7 já saiu, mas o typescript-eslint e o Nest CLI suportam até a 6.0, e lint estrito importa mais aqui do que o compilador mais novo.
- **Isolamento entre tenants em duas camadas.** Toda consulta é filtrada por `tenantId` na camada de serviço, e chaves estrangeiras compostas `(tenant_id, id)` fazem o banco rejeitar qualquer registro que misture dois tenants. Os testes provam as duas.
- **Instantes em UTC, horário de funcionamento local.** Agendamentos são gravados em UTC; o horário semanal é uma regra de relógio local, interpretada no fuso do tenant.
- **Falhar cedo na configuração.** Os dois serviços validam as variáveis de ambiente na subida e não sobem com valores inválidos.
- **Nenhum segredo em log.** Headers de autorização e cookies são mascarados pelo logger desde o primeiro dia.

Registros completos: [decisões de arquitetura](docs/pt/architecture.md).

## Roadmap

- [x] **Fase 1, Fundação:** monorepo, Docker Compose, health checks, CI.
- [x] **Fase 2, Dados e multi-tenancy:** schema Prisma, migrations, seed fictício, testes de isolamento entre tenants.
- [ ] **Fase 3, Autenticação:** cadastro/login, JWT de acesso + refresh token rotativo, papéis (`owner`, `staff`, `customer`).
- [ ] **Fase 4, Agendamento:** disponibilidade, criação/cancelamento, exclusion constraint contra agendamento duplo com teste de concorrência, cache no Redis.
- [ ] **Fase 5, Filas e lembretes:** jobs de lembrete com BullMQ atrás de uma interface de provedor de notificação.
- [ ] **Fase 6, Serviço de IA:** `POST /interpret` com mock determinístico e provedor de LLM real opcional.
- [ ] **Fase 7, RAG:** base de conhecimento por tenant com pgvector e respostas fundamentadas.
- [ ] **Fase 8, Polimento para portfólio:** OpenAPI completo, métricas, revisão de segurança, roteiro de deploy.

## Build in public

Cada fase vira um episódio: o problema, a decisão, uma dificuldade real e como foi resolvida. Veja [docs/pt/build-in-public](docs/pt/build-in-public/).

## Dados e privacidade

Todos os dados deste repositório (seeds, testes, exemplos) são fictícios, e o Slotwise guarda apenas dados de agenda, nunca prontuário. Nenhum dado real de pessoa ou empresa é usado.
