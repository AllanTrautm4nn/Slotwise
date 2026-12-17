# Decisões de arquitetura

[English](../en/architecture.md) | [Português](architecture.md)

ADRs (Architecture Decision Records) curtos. Cada um registra o contexto, a decisão e as consequências. Novos ADRs entram conforme as fases trazem as decisões listadas em "Planejados".

## ADR-001: Monorepo com API em TypeScript e serviço de IA em Python

**Status:** aceito (fase 1)

**Contexto.** O produto tem um núcleo transacional (tenants, agendamento, lembretes) e uma parte de IA (extração de intenção, RAG). Os melhores ecossistemas para cada um são diferentes: NestJS/TypeScript para uma API estruturada e tipada; Python para SDKs de LLM, embeddings e ferramentas de avaliação.

**Decisão.** Um repositório com `apps/api` (NestJS) e `apps/ai-service` (FastAPI). Workspaces do pnpm gerenciam o lado TypeScript; o uv gerencia o lado Python, com lockfile próprio. Os serviços conversam por HTTP com payloads validados por schema. `packages/shared` fica reservado para contratos TypeScript e permanece vazio até existir um segundo consumidor.

**Consequências.** Um pipeline de CI e um arquivo Compose rodam tudo, e uma mudança que envolve os dois serviços entra num único commit. Há duas cadeias de ferramentas para manter atualizadas, e o contrato HTTP precisa ser validado dos dois lados (class-validator/zod na API, Pydantic no serviço de IA).

## ADR-002: Versões das ferramentas e test runner

**Status:** aceito (fase 1)

**Contexto.** Em dezembro de 2026, o NestJS 12 publica pacotes só em ESM e o CLI gera projetos com Vitest e oxlint. O TypeScript 7 é a versão mais recente, mas o typescript-eslint suporta TypeScript abaixo da 6.1. A tag `latest` do Prisma no npm aponta para uma release candidate da 8.0.

**Decisão.**
- Node.js 24 LTS e TypeScript `~6.0`, para que o ESLint com as regras estritas baseadas em tipos do `typescript-eslint` continue funcionando.
- ESLint + Prettier em vez de oxlint, pelo conjunto estrito de regras com tipos e por ser amplamente conhecido.
- Vitest em vez de Jest na API: ESM nativo, API compatível com Jest e padrão do NestJS 12.
- Prisma 7.x estável a partir da fase 2, não a release candidate da 8.0.
- Python 3.13 com uv, Ruff e mypy em modo strict.

**Consequências.** A stack fica em versões com suporte estável das ferramentas. Atualizar para o TypeScript 7 será um passo separado e deliberado, quando o typescript-eslint der suporte.

## ADR-003: Configuração validada na subida, logs sem credenciais

**Status:** aceito (fase 1)

**Contexto.** Containers mal configurados que sobem mesmo assim falham depois, de formas confusas. Logs são um lugar comum para vazamento de tokens e dados pessoais (LGPD).

**Decisão.** Os dois serviços leem e validam as variáveis de ambiente na subida e encerram com valores inválidos (`validateEnv` na API, `pydantic-settings` no serviço de IA). A API usa logs JSON estruturados (pino) com `Authorization`, `Cookie` e `Set-Cookie` mascarados. Requisições de healthcheck não são registradas em nenhum dos serviços, para manter o tráfego real visível.

**Consequências.** Toda nova configuração precisa entrar no validador, no `.env.example`, no manual nos dois idiomas e nos testes. Qualquer campo de log futuro que possa carregar dado pessoal precisa entrar na lista de redação.

## ADR-004: Multi-tenancy com serviços filtrados por tenant e chaves estrangeiras compostas

**Status:** aceito (fase 2)

**Contexto.** Todos os consultórios compartilham um banco. Um único `WHERE tenant_id = ...` esquecido, ou um id de outro tenant passado num cadastro, exporia ou corromperia a agenda de outro consultório. As opções eram um banco por tenant, um schema por tenant, row-level security do PostgreSQL, ou um schema compartilhado com a coluna `tenant_id`.

**Decisão.** Schema compartilhado com `tenant_id` em toda tabela de negócio, garantido em duas camadas:
- **Camada de serviço:** todo método recebe o `tenantId` e o usa na consulta (busca composta `tenantId_id`, `where: { tenantId }` nas listagens). Um registro de outro tenant é tratado como `404`, igual a um inexistente.
- **Banco de dados:** cada tabela de negócio tem um `(tenant_id, id)` único, e as relações apontam para ele com chaves estrangeiras compostas. Um agendamento só pode apontar para profissional, serviço e cliente do próprio tenant, mesmo que o código da aplicação esteja errado.

**Consequências.** Um banco e um caminho de migrations para todos os tenants, com isolamento provado por testes nas duas camadas. As tabelas carregam um `tenant_id` redundante, e as escritas aninhadas do Prisma o herdam do registro pai. Row-level security continua como opção de defesa em profundidade quando as requisições tiverem tenant autenticado (fase 3).

## ADR-005: Armazenamento de tempo: instantes em UTC e horário de funcionamento em hora local

**Status:** aceito (fase 2); avaliação das regras de negócio na fase 4

**Contexto.** Agendamentos são instantes no tempo; horário de funcionamento é uma regra local ("abre às 08:00"), que precisa continuar às 08:00 mesmo se o deslocamento em relação ao UTC mudar.

**Decisão.** Agendamentos e ausências são `timestamptz`, sempre gravados em UTC. O horário semanal fica como dia da semana mais minutos desde a meia-noite local, interpretado no fuso IANA do tenant (`tenants.timezone`, padrão `America/Sao_Paulo`).

**Consequências.** Instantes são inequívocos e ordenáveis; o horário de funcionamento resiste a mudanças de fuso. A fase 4 precisa converter entre os dois usando o fuso do tenant, com testes na virada do dia. O seed usa o deslocamento fixo `-03:00`, correto para São Paulo hoje, mas substituído por código ciente de fuso na fase 4.

## ADRs planejados

- Conflito de horários (exclusion constraint no PostgreSQL com range de tempo, mais validação na aplicação) — fase 4.
- Filas e lembretes (BullMQ, interface de provedor) — fase 5.
- Abstração do provedor de IA (mock determinístico por padrão, provedor real opcional) — fase 6.
