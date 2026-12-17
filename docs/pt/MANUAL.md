# Manual do Slotwise

[English](../en/MANUAL.md) | [Português](MANUAL.md)

Este manual descreve o Slotwise como está hoje e o que está planejado. Cada seção marca o que ainda não existe com **(planejado, fase N)**. Ele é atualizado ao fim de cada fase.

**Fase atual:** 2 de 8 (dados e multi-tenancy), concluída.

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

O Slotwise é um SaaS de agendamento multi-tenant para qualquer negócio que trabalha com hora marcada. O cenário de referência usado no seed, nos testes e nos exemplos é um **consultório**: cada consultório (tenant) cadastra seus serviços, profissionais e horários de funcionamento, os pacientes agendam consultas, e um assistente de IA interpreta mensagens em linguagem natural ("quero uma consulta sexta de manhã") para sugerir horários e responder dúvidas sobre o consultório, usando apenas as informações que o próprio consultório cadastrou. Lembretes automáticos são enviados antes de cada agendamento.

**Objetivos**

- Impedir agendamento duplo de um profissional, inclusive com requisições simultâneas.
- Isolamento estrito de dados entre tenants.
- Rodar totalmente offline em desenvolvimento e testes: o provedor de IA tem um mock determinístico e as notificações vão para o log.

**Não escopo**

- Pagamentos, faturamento e recursos de marketplace.
- Prontuário eletrônico, receitas ou qualquer dado clínico. O Slotwise guarda apenas dados de agenda.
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
| `apps/api` | API principal: autenticação, tenants, serviços, profissionais, disponibilidade, agendamentos, lembretes. | Camada de dados e serviços com escopo de tenant (fase 2); ainda sem endpoints de negócio |
| `apps/ai-service` | Extração de intenção e respostas fundamentadas por tenant, atrás de uma interface de provedor. | Só health check (fase 1) |
| PostgreSQL + pgvector | Dados do negócio, constraints de conflito, embeddings da base de conhecimento. | Schema e migrations aplicados pelo job `migrate` |
| Redis | Cache de disponibilidade e filas do BullMQ. | No ar, ainda sem uso |

### Fluxo de uma requisição

Hoje, o único fluxo HTTP é o health check, usado pelo Docker e pelo CI:

```mermaid
sequenceDiagram
    participant D as Docker / CI
    participant A as API (NestJS)
    participant T as Terminus
    participant DB as PostgreSQL
    D->>A: GET /health
    A->>T: executa indicadores
    T->>T: heap abaixo de 512 MB
    T->>DB: SELECT 1
    T-->>A: memory_heap up, database up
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
    C->>A: "consulta sexta de manhã"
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
| Prisma + @prisma/adapter-pg | 7.10 | Client tipado, migrations SQL versionadas; o Prisma 7 fala com o PostgreSQL por um driver adapter. | Prisma 8 RC: ainda não estável. TypeORM: tipagem mais fraca. Só SQL puro: sem tipos gerados. |
| tsx | 4 | Executa o script de seed em TypeScript que importa o client gerado. | Type stripping do Node: não executa o TypeScript do client gerado como está. |
| BullMQ | 6 **(planejado, fase 5)** | Jobs com atraso e retentativas sobre o Redis. | Polling com cron: impreciso, sem retentativas. |
| Docker Compose / GitHub Actions | v2 / — | Stack com um comando e CI a cada push. | — |

## 4. Árvore de pastas

```
slotwise/
  apps/
    api/                      # API NestJS
      prisma/
        schema.prisma         # modelo de dados
        migrations/           # migrations SQL versionadas
        seed.ts               # seed fictício (dois consultórios)
      prisma.config.ts        # configuração do Prisma CLI
      src/
        config/env.ts         # validação do ambiente
        prisma/               # PrismaService (conexão com o banco)
        common/               # paginação e tradução de erros do banco
        tenants/ users/ services/ professionals/ appointments/
        health/               # GET /health
        generated/            # client do Prisma, gerado, não versionado
        app.module.ts
        main.ts
      test/                   # testes e2e e de integração (PostgreSQL)
        support/              # fixtures e preparo do banco de testes
      Dockerfile              # imagem de runtime + alvo do job "migrate"
    ai-service/               # serviço FastAPI
      app/
        config.py             # configurações via variáveis AI_*
        routers/health.py     # GET /health
        main.py, __main__.py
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

Definido em `apps/api/prisma/schema.prisma` e criado pelas migrations em `apps/api/prisma/migrations/`. Toda tabela de negócio tem `tenant_id`, e as relações entre tabelas de negócio usam **chaves estrangeiras compostas** `(tenant_id, id)`. Assim o próprio banco rejeita, por exemplo, uma consulta cujo profissional pertence a outro consultório.

```mermaid
erDiagram
    TENANT ||--o{ USER : tem
    TENANT ||--o{ SERVICE : oferece
    TENANT ||--o{ PROFESSIONAL : emprega
    PROFESSIONAL ||--o{ PROFESSIONAL_SERVICE : executa
    SERVICE ||--o{ PROFESSIONAL_SERVICE : "executado por"
    PROFESSIONAL ||--o{ WORKING_HOURS : trabalha
    PROFESSIONAL ||--o{ AVAILABILITY_EXCEPTION : "fica ausente"
    PROFESSIONAL ||--o{ APPOINTMENT : atende
    SERVICE ||--o{ APPOINTMENT : "agendado como"
    USER ||--o{ APPOINTMENT : agenda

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

| Tabela | Finalidade | Regras principais |
|---|---|---|
| `tenants` | Um negócio (por exemplo, um consultório). | `slug` único; `timezone` padrão `America/Sao_Paulo`. |
| `users` | Uma pessoa com papel (`owner`, `staff`, `customer`) em um tenant. | E-mail único por tenant (gravado em minúsculas); o mesmo e-mail pode existir em dois tenants. |
| `services` | O que é oferecido, com duração e preço. | Nome único por tenant; `duration_minutes > 0`; `price_cents >= 0` (dinheiro em centavos, nunca float). |
| `professionals` | Quem executa os serviços. | — |
| `professional_services` | Quais serviços cada profissional executa. | Os dois lados precisam ser do mesmo tenant (chaves compostas). |
| `working_hours` | Horário semanal de cada profissional, no **horário local de relógio** do tenant. | `weekday` de 0 (domingo) a 6; `0 <= start_minute < end_minute <= 1440`. |
| `availability_exceptions` | Ausências (feriados, férias), em UTC. | `starts_at < ends_at`. |
| `appointments` | Um intervalo de tempo para um profissional, um serviço e um cliente, em UTC. | `starts_at < ends_at`; status `scheduled`, `cancelled` ou `completed`. A exclusion constraint contra sobreposição chega na fase 4. |

Os identificadores são UUID v7 (ordenados por tempo, bons para índice). Os timestamps são `timestamptz`. Apagar um tenant apaga todos os seus dados; apagar um profissional, serviço ou cliente que ainda tem agendamentos é recusado.

## 6. Módulos e regras

**Implementado**

- `config`: valida `NODE_ENV`, `PORT`, `LOG_LEVEL` e `DATABASE_URL` na subida. Valor inválido encerra o processo com mensagem clara.
- `prisma`: um `PrismaService` compartilhado (PostgreSQL via `@prisma/adapter-pg`), fechado no desligamento.
- `tenants`: cria e lê um tenant.
- `users`, `services`, `professionals`: listagem paginada, leitura e criação com escopo de tenant; `services` também atualiza. Profissionais podem ser ligados a serviços do mesmo tenant.
- `appointments`: listagem paginada (com filtro opcional por profissional) e leitura com escopo de tenant. A criação de agendamentos chega na fase 4.
- `health`: informa que o serviço está vivo e falha quando o heap passa de 512 MB ou o banco não responde em 1 segundo.
- Logs: JSON com `Authorization`, `Cookie` e `Set-Cookie` mascarados; requisições de healthcheck não são registradas.

**Regras**

- Todo método de serviço recebe o `tenantId` e filtra por ele. Não existe método que leia um registro de negócio só pelo `id`.
- Um registro de outro tenant se comporta exatamente como um inexistente: `404 Resource not found`. Isso evita revelar que um id existe em outro lugar.
- Erros do banco viram erros HTTP genéricos: não encontrado (404), duplicado (409), referência a registro fora do tenant (404). Mensagens internas nunca chegam a quem chamou.
- Paginação: `page` começa em 1, `pageSize` tem padrão 20 e limite 100; valores inválidos voltam ao padrão. As respostas trazem `items`, `page`, `pageSize`, `total` e `totalPages`.

**Planejado**

- Endpoints HTTP para estes módulos, com o tenant vindo do usuário autenticado (fase 3).
- `auth` (fase 3), regras de `availability` e agendamento (fase 4), `notifications` (fase 5), `ai` (fase 6).
- Regra: um profissional nunca tem dois agendamentos sobrepostos, garantido por exclusion constraint no PostgreSQL e por validação na aplicação (fase 4).
- Regra: horário de funcionamento é avaliado no fuso do tenant, e os dados são armazenados em UTC (fase 4).

## 7. API

**Implementado**

| Serviço | Método e caminho | Resposta |
|---|---|---|
| API | `GET /health` | `200 {"status":"ok","info":{"memory_heap":{"status":"up"},"database":{"status":"up"}},...}`, ou `503` quando alguma checagem falha |
| Serviço de IA | `GET /health` | `200 {"status":"ok","service":"ai-service","version":"0.1.0"}` |
| Serviço de IA | `GET /docs` | Documentação OpenAPI interativa, desligada quando `AI_ENV=production` |

**Planejado:** endpoints de negócio para tenants, usuários, serviços e profissionais quando a autenticação puder identificar o tenant (fase 3), endpoints de agendamento (fase 4), `POST /interpret` (fase 6), OpenAPI/Swagger completo com exemplos (fase 8).

## 8. Segurança

**Implementado**

- Nenhum segredo no repositório: o `.env` é ignorado pelo git e o `.env.example` só tem valores locais de exemplo.
- Credenciais são mascaradas nos logs.
- A configuração é validada na subida.
- Os containers rodam com usuário não root (`node` e `appuser`).
- O serviço de IA esconde a documentação interativa em produção.
- O CI roda com permissão somente de leitura no repositório.
- Todos os dados de seed, testes e exemplos são fictícios (LGPD). Os e-mails do seed usam o domínio reservado `example.com`.
- Isolamento entre tenants em duas camadas: consultas com escopo de tenant na camada de serviço e chaves estrangeiras compostas no banco. Os testes provam as duas (veja a [seção 10](#10-testes)).
- Registros de outros tenants retornam 404, e mensagens de erro do banco nunca são expostas.

**Planejado:** hash de senha com argon2, JWT de vida curta com refresh token rotativo e checagem de papéis (fase 3); rate limit, headers de segurança e remoção do `X-Powered-By` (fase 8); defesas contra prompt injection e saída do LLM validada por schema (fase 6).

## 9. Como rodar

Requisitos: Docker com Compose v2. Para rodar fora dos containers: Node.js 24, pnpm 12 e uv.

```bash
cp .env.example .env
docker compose up --build                                  # o job migrate roda primeiro, depois a API sobe
docker compose ps -a                                       # migrate "Exited (0)", os outros quatro "healthy"
docker compose run --rm migrate pnpm exec prisma db seed   # opcional: carrega os dois consultórios fictícios
```

O serviço `migrate` é um job de execução única, construído a partir do estágio de build da imagem da API. Ele aplica as migrations pendentes com `prisma migrate deploy` e termina; a API só sobe depois que ele conclui com sucesso.

### Variáveis de ambiente

| Variável | Usada por | Padrão | Descrição |
|---|---|---|---|
| `POSTGRES_USER` | postgres | `slotwise` | Usuário do banco criado na primeira subida. |
| `POSTGRES_PASSWORD` | postgres | `slotwise_local_only` | Senha só para uso local. Use um segredo gerado em qualquer ambiente compartilhado. |
| `POSTGRES_DB` | postgres | `slotwise` | Banco criado na primeira subida. |
| `POSTGRES_PORT` | compose | `5432` | Porta do host mapeada para o PostgreSQL. |
| `DATABASE_URL` | api, Prisma CLI, seed | montada a partir das variáveis acima | String de conexão usada **a partir do host** (`pnpm start:dev`, migrations, seed). Dentro do Compose, a API e o job migrate recebem uma URL que aponta para o serviço `postgres`. Obrigatória para a API. |
| `DATABASE_URL_TEST` | testes e2e | `postgresql://slotwise:slotwise_local_only@localhost:5432/slotwise_test` | Banco separado para os testes e2e. As migrations são aplicadas antes de cada execução; ele nunca é apagado. |
| `REDIS_PORT` | compose | `6379` | Porta do host mapeada para o Redis. |
| `NODE_ENV` | api | `production` no Compose, `development` fora dele | `development`, `test` ou `production`. `development` ativa logs legíveis. |
| `API_PORT` | compose | `3000` | Porta do host mapeada para a API. |
| `PORT` | api | `3000` | Porta em que a API escuta dentro do container. |
| `LOG_LEVEL` | api | `info` | `fatal`, `error`, `warn`, `info`, `debug`, `trace` ou `silent`. |
| `AI_ENV` | ai-service | `development` | `development`, `test` ou `production`. Produção esconde o `/docs`. |
| `AI_LOG_LEVEL` | ai-service | `info` | `critical`, `error`, `warning`, `info` ou `debug`. |
| `AI_SERVICE_PORT` | compose | `8000` | Porta do host mapeada para o serviço de IA. |

A API e o Prisma CLI leem o `.env` da raiz do repositório quando ele existe; variáveis já definidas no ambiente têm prioridade.

### API sem Docker

```bash
docker compose up -d postgres                     # só o banco
pnpm install
pnpm --filter @slotwise/api prisma:generate       # gera src/generated/prisma
pnpm --filter @slotwise/api db:deploy             # aplica as migrations
pnpm --filter @slotwise/api db:seed               # dados fictícios, opcional
pnpm --filter @slotwise/api start:dev             # http://localhost:3000/health

cd apps/ai-service
uv sync
uv run python -m app                              # http://localhost:8000/health
```

Ao mudar o `schema.prisma`, crie uma migration com `pnpm --filter @slotwise/api db:migrate -- --name <mudanca>` e versione a pasta gerada.

### Dados do seed

Dois consultórios fictícios, ambos abertos de segunda a sexta, das 08:00 às 12:00 e das 13:00 às 18:00 (horário de São Paulo):

| Tenant | Serviços | Profissionais | Usuários |
|---|---|---|---|
| Clínica Vida Serena (`clinica-vida-serena`) | Consulta clínica geral, retorno, check-up anual | 2 clínicos gerais | 1 owner, 1 staff, 2 pacientes |
| Odonto Sorriso Claro (`odonto-sorriso-claro`) | Avaliação odontológica, limpeza, clareamento | 2 dentistas | 1 owner, 2 pacientes |

Cada consultório recebe três agendamentos na próxima segunda-feira. Rodar o seed de novo substitui apenas esses dois tenants.

## 10. Testes

```bash
# API
pnpm --filter @slotwise/api prisma:generate
pnpm --filter @slotwise/api lint
pnpm --filter @slotwise/api format:check
pnpm --filter @slotwise/api typecheck
pnpm --filter @slotwise/api test         # unitários, sem banco
docker compose up -d postgres
pnpm --filter @slotwise/api test:e2e     # e2e e integração, precisa do PostgreSQL

# Serviço de IA
cd apps/ai-service
uv run ruff check . && uv run ruff format --check .
uv run mypy
uv run pytest
```

| Suíte | Testes | O que cobre |
|---|---|---|
| API unitários | 26 | Validação de ambiente (incluindo `DATABASE_URL`), limites da paginação, tradução de erros do banco sem vazar mensagens. |
| API e2e | 12 | `/health` com banco; **isolamento entre tenants**: listar, ler, atualizar e ligar registros entre tenants; mesmo e-mail em dois tenants; chave estrangeira composta rejeitando agendamento com tenants misturados; CHECK constraints; exclusão de tenant. |
| Serviço de IA | 7 | `/health`, 404, padrões e validação das configurações, `/docs` escondido em produção. |

A suíte e2e aplica as migrations no `DATABASE_URL_TEST` e cria tenants com nomes únicos em cada teste, então nunca precisa apagar o banco.

O CI (`.github/workflows/ci.yml`) roda as mesmas checagens a cada push e pull request, com um PostgreSQL de serviço para a suíte e2e e uma execução do seed, depois constrói as imagens e faz um smoke test da stack com `docker compose up --wait`.

## 11. Deploy

**(planejado, fase 8)** Um roteiro documentado de deploy no Render ou na AWS. Nenhum deploy pago acontece sem aprovação explícita. Hoje os dois serviços já saem como imagens Docker multi-stage com healthcheck, prontas para qualquer plataforma de containers.

## 12. ADRs

As decisões de arquitetura ficam em [architecture.md](architecture.md):

- ADR-001: Monorepo com API em TypeScript e serviço de IA em Python.
- ADR-002: Versões das ferramentas e test runner.
- ADR-003: Configuração validada na subida, logs sem credenciais.
- ADR-004: Multi-tenancy com serviços filtrados por tenant e chaves estrangeiras compostas.
- ADR-005: Armazenamento de tempo: instantes em UTC e horário de funcionamento em hora local.

## 13. Glossário

| Termo | Significado |
|---|---|
| Tenant | Um negócio que usa o Slotwise, com dados isolados. |
| Profissional | Quem executa os serviços (médico, dentista). |
| Slot | Um intervalo livre em que um serviço pode ser agendado. |
| Exclusion constraint | Constraint do PostgreSQL que rejeita linhas com intervalos sobrepostos. |
| Chave estrangeira composta | Chave estrangeira formada por várias colunas, aqui `(tenant_id, id)`, que amarra a referência a um único tenant. |
| Migration | Arquivo SQL versionado que altera o schema do banco; aplicado em ordem e nunca editado depois de publicado. |
| Seed | Dados fictícios carregados para desenvolvimento e demonstração. |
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
| `Cannot find module '../generated/prisma/client.js'` ou muitos erros de tipo | O client do Prisma é gerado, não versionado. Rode `pnpm --filter @slotwise/api prisma:generate`. |
| `The datasource.url property is required` | O Prisma CLI precisa da `DATABASE_URL`. Copie o `.env.example` para `.env` ou exporte a variável. |
| O container da API nunca sobe e o `migrate` mostra `Exited (1)` | Uma migration falhou. Veja `docker compose logs migrate`. |
| Testes e2e falham com erro de conexão | O PostgreSQL não está rodando ou o `DATABASE_URL_TEST` aponta para outro lugar. Rode `docker compose up -d postgres`. |
| Mudanças de quebra de linha no Windows | O repositório força LF pelo `.gitattributes`. Rode `git add --renormalize .` se necessário. |

## 15. Roadmap

- [x] Fase 1, Fundação: monorepo, Docker Compose, health checks, CI.
- [x] Fase 2, Dados e multi-tenancy: schema Prisma, migrations, seed fictício, testes de isolamento entre tenants.
- [ ] Fase 3, Autenticação e autorização.
- [ ] Fase 4, Agendamento com proteção contra conflito e cache de disponibilidade.
- [ ] Fase 5, Filas e lembretes.
- [ ] Fase 6, Serviço de IA com `/interpret`.
- [ ] Fase 7, RAG com pgvector.
- [ ] Fase 8, Polimento para portfólio e roteiro de deploy.
