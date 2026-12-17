# Manual do Slotwise

[English](../en/MANUAL.md) | [Português](MANUAL.md)

Este manual descreve o Slotwise como está hoje e o que está planejado. Cada seção marca o que ainda não existe com **(planejado, fase N)**. Ele é atualizado ao fim de cada fase.

**Fase atual:** 1 de 8 (fundação), concluída.

## Sumário

1. [Visão geral e não escopo](#1-visão-geral-e-não-escopo)
2. [Arquitetura](#2-arquitetura)
3. [Tecnologias](#3-tecnologias)
4. [Árvore de pastas](#4-árvore-de-pastas)
5. [Modelo de dados](#5-modelo-de-dados)
6. [Módulos e regras](#6-módulos-e-regras)
7. [API](#7-api)
8. [Segurança](#8-segurança)
9. [Como rodar](#9-como-rodar)
10. [Testes](#10-testes)
11. [Deploy](#11-deploy)
12. [ADRs](#12-adrs)
13. [Glossário](#13-glossário)
14. [Problemas comuns](#14-problemas-comuns)
15. [Roadmap](#15-roadmap)

## 1. Visão geral e não escopo

O Slotwise é um SaaS de agendamento multi-tenant para pequenos negócios de serviço, como barbearias, petshops e clínicas. Cada negócio (tenant) cadastra seus serviços, profissionais e horários de funcionamento. Os clientes agendam horários, e um assistente de IA interpreta mensagens em linguagem natural ("quero cortar o cabelo sábado de manhã") para sugerir horários e responder dúvidas sobre o negócio, usando apenas as informações que o próprio negócio cadastrou. Lembretes automáticos são enviados antes de cada agendamento.

**Objetivos**

- Impedir agendamento duplo de um profissional, inclusive com requisições simultâneas.
- Isolamento estrito de dados entre tenants.
- Rodar totalmente offline em desenvolvimento e testes: o provedor de IA tem um mock determinístico e as notificações vão para o log.

**Não escopo**

- Pagamentos, faturamento e recursos de marketplace.
- Aplicação front-end. O Slotwise é uma API, consumida por clientes via HTTP.
- Envio real de e-mail ou WhatsApp. Os provedores ficam atrás de uma interface, e só a implementação que registra em log é entregue.
- Chat livre. O serviço de IA retorna intenções estruturadas e respostas fundamentadas, nunca conversa aberta.

## 2. Arquitetura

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

| Componente | Responsabilidade | Situação |
|---|---|---|
| `apps/api` | API principal: autenticação, tenants, serviços, profissionais, disponibilidade, agendamentos, lembretes. | Só health check (fase 1) |
| `apps/ai-service` | Extração de intenção e respostas fundamentadas por tenant, atrás de uma interface de provedor. | Só health check (fase 1) |
| PostgreSQL + pgvector | Dados do negócio, constraints de conflito, embeddings da base de conhecimento. | No ar, ainda sem schema |
| Redis | Cache de disponibilidade e filas do BullMQ. | No ar, ainda sem uso |

### Fluxo de uma requisição

Hoje, o único fluxo é o health check, usado pelo Docker e pelo CI:

```mermaid
sequenceDiagram
    participant D as Docker / CI
    participant A as API (NestJS)
    participant T as Terminus
    D->>A: GET /health
    A->>T: executa indicadores
    T-->>A: memory_heap up
    A-->>D: 200 {"status":"ok", ...}
```

O fluxo de agendamento pelo assistente **(planejado, fases 4 a 6)**:

```mermaid
sequenceDiagram
    participant C as Cliente
    participant A as API
    participant AI as Serviço de IA
    participant DB as PostgreSQL
    participant Q as Redis / BullMQ
    C->>A: "cortar o cabelo sábado de manhã"
    A->>AI: POST /interpret (mensagem + contexto do tenant)
    AI-->>A: intent=book_appointment, serviço, data, período
    A->>DB: horários livres no período
    A-->>C: horários sugeridos
    C->>A: confirma horário
    A->>DB: insere agendamento (exclusion constraint)
    A->>Q: agenda job de lembrete
    A-->>C: 201 Created
```

## 3. Tecnologias

| Tecnologia | Versão | Motivo | Alternativas descartadas |
|---|---|---|---|
| Node.js | 24 LTS | Suporte até abril de 2028, ecossistema maduro. | Node 26 LTS: mais novo, mas com menos bibliotecas testadas nele hoje. |
| TypeScript | ~6.0 (`strict`) | Tipagem estrita com suporte completo do typescript-eslint. | TypeScript 7: ainda sem suporte do typescript-eslint e do Nest CLI. |
| NestJS | 12 | Módulos, injeção de dependência e convenções que escalam para vários domínios. | Express ou Fastify puros: mais código de cola para a mesma estrutura. |
| pnpm | 12 | Workspaces rápidos e estritos para o monorepo. | npm workspaces: mais lento e menos estrito com dependências não declaradas. |
| Vitest | 4 | ESM nativo (o NestJS 12 é só ESM), API compatível com Jest. | Jest: precisa de flag experimental do Node para ESM. |
| ESLint + typescript-eslint | 10 / 8 | Regras estritas baseadas em tipos, amplamente conhecidas. | oxlint (padrão do Nest 12): mais rápido, conjunto de regras menor. |
| Prettier | 3 | Formatação consistente, sem discussão. | Regras de estilo do ESLint: mais lentas e ruidosas. |
| pino (nestjs-pino) | 10 / 5 | Logs JSON estruturados e rápidos, com redação. | Logger padrão do Nest: texto puro, sem redação. |
| @nestjs/terminus | 12 | Health checks padronizados, prontos para indicadores de banco e Redis. | Endpoint escrito à mão: sem formato padrão. |
| Python | 3.13 | Tipado, com amplo suporte de bibliotecas. | Python 3.14: parte das ferramentas ainda está se adaptando. |
| FastAPI + Pydantic | 0.168 / 2.14 | Validação tipada de requisição e resposta, OpenAPI automático. | Flask: sem validação nem tipagem nativas. |
| uv | 0.13 | Instalação rápida e lockfile para builds reproduzíveis. | pip + requirements, Poetry: mais lentos, lock mais fraco. |
| Ruff / mypy (strict) | 0.17 / 2.5 | Lint, formatação e checagem de tipos no Python. | flake8 + black + isort: três ferramentas em vez de uma. |
| PostgreSQL + pgvector | 18 | Dados relacionais, exclusion constraints e vetores num só banco. | Banco vetorial separado: mais infraestrutura para pouca escala. |
| Redis | 8 | Cache e backend do BullMQ. | RabbitMQ: só filas, sem cache. |
| Prisma | 7.x **(planejado, fase 2)** | Client tipado e migrations versionadas. | Prisma 8 RC: ainda não estável. TypeORM: tipagem mais fraca. |
| BullMQ | 6 **(planejado, fase 5)** | Jobs com atraso e retentativas sobre o Redis. | Polling com cron: impreciso, sem retentativas. |
| Docker Compose / GitHub Actions | v2 / — | Stack com um comando e CI a cada push. | — |

## 4. Árvore de pastas

```
slotwise/
  apps/
    api/                      # API NestJS
      src/
        config/env.ts         # validação do ambiente
        health/               # GET /health
        app.module.ts
        main.ts
      test/                   # testes e2e (HTTP)
      Dockerfile
    ai-service/               # serviço FastAPI
      app/
        config.py             # configurações via variáveis AI_*
        routers/health.py     # GET /health
        main.py
      tests/
      pyproject.toml, uv.lock
      Dockerfile
  packages/shared/            # contratos TypeScript compartilhados (vazio até ser necessário)
  docs/
    en/  MANUAL.md, architecture.md, build-in-public/
    pt/  MANUAL.md, architecture.md, build-in-public/
  .github/workflows/ci.yml
  docker-compose.yml
  .env.example
  README.md, README.pt-BR.md
```

## 5. Modelo de dados

**(planejado, fase 2)** Ainda não há tabelas. O modelo planejado, em que toda tabela de negócio tem `tenantId`:

```mermaid
erDiagram
    TENANT ||--o{ USER : tem
    TENANT ||--o{ SERVICE : oferece
    TENANT ||--o{ PROFESSIONAL : emprega
    PROFESSIONAL ||--o{ AVAILABILITY : trabalha
    PROFESSIONAL ||--o{ APPOINTMENT : atende
    SERVICE ||--o{ APPOINTMENT : "agendado como"
    USER ||--o{ APPOINTMENT : agenda
```

- `tenant`: um negócio (barbearia, petshop).
- `user`: uma pessoa com papel (`owner`, `staff`, `customer`) dentro de um tenant.
- `service`: o que é oferecido, com duração e preço.
- `professional`: quem executa os serviços.
- `availability`: horário semanal de funcionamento e exceções (feriados, folgas).
- `appointment`: um intervalo de tempo para um profissional, um serviço e um cliente. Armazenado em UTC.

## 6. Módulos e regras

**Implementado**

- `config`: valida `NODE_ENV`, `PORT` e `LOG_LEVEL` na subida. Valor inválido encerra o processo com mensagem clara.
- `health`: informa que o serviço está vivo e falha quando o heap passa de 512 MB.
- Logs: JSON com `Authorization`, `Cookie` e `Set-Cookie` mascarados; requisições de healthcheck não são registradas.

**Planejado**

- `tenants`, `users` (fase 2), `auth` (fase 3), `services`, `professionals`, `availability`, `appointments` (fase 4), `notifications` (fase 5), `ai` (fase 6).
- Regra: um profissional nunca tem dois agendamentos sobrepostos, garantido por exclusion constraint no PostgreSQL e por validação na aplicação (fase 4).
- Regra: horário de funcionamento é avaliado em `America/Sao_Paulo`, e os dados são armazenados em UTC (fase 4).
- Regra: toda consulta é filtrada por `tenantId` (fase 2).

## 7. API

**Implementado**

| Serviço | Método e caminho | Resposta |
|---|---|---|
| API | `GET /health` | `200 {"status":"ok","info":{"memory_heap":{"status":"up"}},...}`, ou `503` quando não saudável |
| Serviço de IA | `GET /health` | `200 {"status":"ok","service":"ai-service","version":"0.1.0"}` |
| Serviço de IA | `GET /docs` | Documentação OpenAPI interativa, desligada quando `AI_ENV=production` |

**Planejado:** OpenAPI/Swagger completo da API principal com exemplos (fase 8), endpoints de autenticação (fase 3), de agendamento (fase 4) e `POST /interpret` (fase 6).

## 8. Segurança

**Implementado**

- Nenhum segredo no repositório: o `.env` é ignorado pelo git e o `.env.example` só tem valores locais de exemplo.
- Credenciais são mascaradas nos logs.
- A configuração é validada na subida.
- Os containers rodam com usuário não root (`node` e `appuser`).
- O serviço de IA esconde a documentação interativa em produção.
- O CI roda com permissão somente de leitura no repositório.
- Todos os dados de seed, testes e exemplos são fictícios (LGPD).

**Planejado:** hash de senha com argon2, JWT de vida curta com refresh token rotativo e checagem de papéis (fase 3); rate limit, headers de segurança e remoção do `X-Powered-By` (fase 8); defesas contra prompt injection e saída do LLM validada por schema (fase 6).

## 9. Como rodar

Requisitos: Docker com Compose v2. Para rodar fora dos containers: Node.js 24, pnpm 12 e uv.

```bash
cp .env.example .env
docker compose up --build
docker compose ps     # os quatro serviços devem aparecer como "healthy"
```

### Variáveis de ambiente

| Variável | Usada por | Padrão | Descrição |
|---|---|---|---|
| `POSTGRES_USER` | postgres | `slotwise` | Usuário do banco criado na primeira subida. |
| `POSTGRES_PASSWORD` | postgres | `slotwise_local_only` | Senha só para uso local. Use um segredo gerado em qualquer ambiente compartilhado. |
| `POSTGRES_DB` | postgres | `slotwise` | Banco criado na primeira subida. |
| `POSTGRES_PORT` | compose | `5432` | Porta do host mapeada para o PostgreSQL. |
| `REDIS_PORT` | compose | `6379` | Porta do host mapeada para o Redis. |
| `NODE_ENV` | api | `production` no Compose, `development` fora dele | `development`, `test` ou `production`. `development` ativa logs legíveis. |
| `API_PORT` | compose | `3000` | Porta do host mapeada para a API. |
| `PORT` | api | `3000` | Porta em que a API escuta dentro do container. |
| `LOG_LEVEL` | api | `info` | `fatal`, `error`, `warn`, `info`, `debug`, `trace` ou `silent`. |
| `AI_ENV` | ai-service | `development` | `development`, `test` ou `production`. Produção esconde o `/docs`. |
| `AI_LOG_LEVEL` | ai-service | `info` | `critical`, `error`, `warning`, `info` ou `debug`. |
| `AI_SERVICE_PORT` | compose | `8000` | Porta do host mapeada para o serviço de IA. |

### Sem Docker

```bash
pnpm install
pnpm --filter @slotwise/api start:dev        # http://localhost:3000/health

cd apps/ai-service
uv sync
uv run uvicorn app.main:app --reload          # http://localhost:8000/health
```

## 10. Testes

```bash
# API
pnpm --filter @slotwise/api lint
pnpm --filter @slotwise/api format:check
pnpm --filter @slotwise/api typecheck
pnpm --filter @slotwise/api test         # unitários
pnpm --filter @slotwise/api test:e2e     # ponta a ponta via HTTP

# Serviço de IA
cd apps/ai-service
uv run ruff check . && uv run ruff format --check .
uv run mypy
uv run pytest
```

| Suíte | Testes | O que cobre |
|---|---|---|
| API unitários | 8 | Validação de ambiente: padrões, valores válidos, portas e enums inválidos. |
| API e2e | 2 | `/health` retorna `ok`; rota desconhecida retorna 404. |
| Serviço de IA | 7 | `/health`, 404, padrões e validação das configurações, `/docs` escondido em produção. |

O CI (`.github/workflows/ci.yml`) roda as mesmas checagens a cada push e pull request, depois constrói as imagens e faz um smoke test da stack com `docker compose up --wait`.

## 11. Deploy

**(planejado, fase 8)** Um roteiro documentado de deploy no Render ou na AWS. Nenhum deploy pago acontece sem aprovação explícita. Hoje os dois serviços já saem como imagens Docker multi-stage com healthcheck, prontas para qualquer plataforma de containers.

## 12. ADRs

As decisões de arquitetura ficam em [architecture.md](architecture.md):

- ADR-001: Monorepo com API em TypeScript e serviço de IA em Python.
- ADR-002: Versões das ferramentas e test runner.
- ADR-003: Configuração validada na subida, logs sem credenciais.

## 13. Glossário

| Termo | Significado |
|---|---|
| Tenant | Um negócio que usa o Slotwise, com dados isolados. |
| Profissional | Quem executa os serviços (barbeiro, tosador). |
| Slot | Um intervalo livre em que um serviço pode ser agendado. |
| Exclusion constraint | Constraint do PostgreSQL que rejeita linhas com intervalos sobrepostos. |
| Healthcheck | Endpoint ou comando que diz ao orquestrador se o serviço está funcionando. |
| RAG | Retrieval-augmented generation: respostas montadas só com textos recuperados do negócio. |
| ADR | Architecture Decision Record, registro curto de decisão de arquitetura. |
| ESM | ECMAScript modules, o sistema de módulos padrão do JavaScript. |

## 14. Problemas comuns

| Sintoma | Causa e solução |
|---|---|
| `port is already allocated` no `docker compose up` | Outro processo usa a porta 3000, 8000, 5432 ou 6379. Troque `API_PORT`, `AI_SERVICE_PORT`, `POSTGRES_PORT` ou `REDIS_PORT` no `.env`. |
| Container da API encerra com `PORT must be an integer...` ou `... must be one of` | Valor inválido no `.env`. Corrija usando a tabela da [seção 9](#9-como-rodar). |
| `docker compose ps` mostra `starting` por muito tempo | Na primeira subida, o PostgreSQL inicializa o volume. Aguarde ou veja `docker compose logs postgres`. |
| `pnpm: command not found` | Instale o pnpm 12: `npm install -g pnpm@12`. |
| Mudanças de quebra de linha no Windows | O repositório força LF pelo `.gitattributes`. Rode `git add --renormalize .` se necessário. |

## 15. Roadmap

- [x] Fase 1, Fundação: monorepo, Docker Compose, health checks, CI.
- [ ] Fase 2, Dados e multi-tenancy.
- [ ] Fase 3, Autenticação e autorização.
- [ ] Fase 4, Agendamento com proteção contra conflito e cache de disponibilidade.
- [ ] Fase 5, Filas e lembretes.
- [ ] Fase 6, Serviço de IA com `/interpret`.
- [ ] Fase 7, RAG com pgvector.
- [ ] Fase 8, Polimento para portfólio e roteiro de deploy.
