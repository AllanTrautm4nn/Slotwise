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

## ADRs planejados

- Estratégia de multi-tenancy (`tenantId` em toda tabela de negócio, garantido na camada de serviço) — fase 2.
- Conflito de horários (exclusion constraint no PostgreSQL com range de tempo, mais validação na aplicação) — fase 4.
- Timezone (armazenar em UTC, aplicar regras de negócio em `America/Sao_Paulo`) — fase 4.
- Filas e lembretes (BullMQ, interface de provedor) — fase 5.
- Abstração do provedor de IA (mock determinístico por padrão, provedor real opcional) — fase 6.
