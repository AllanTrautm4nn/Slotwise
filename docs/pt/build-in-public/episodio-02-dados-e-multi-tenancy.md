# Episódio 02: Dados e multi-tenancy

[English](../../en/build-in-public/episodio-02-dados-e-multi-tenancy.md) | [Português](episodio-02-dados-e-multi-tenancy.md)

## O problema da fase

Vários consultórios dividem o mesmo banco de dados. A agenda e os pacientes de um nunca podem aparecer para o outro, nem por um bug. Esta fase cria o modelo de dados (tenants, usuários, serviços, profissionais, horários, ausências e agendamentos), as migrations, um seed fictício com dois consultórios e os testes que provam o isolamento.

## A decisão técnica e por quê

- **Schema compartilhado com `tenant_id` em toda tabela de negócio.** Um banco por cliente seria isolamento forte, mas caro de operar para pequenos consultórios. Um schema compartilhado com coluna de tenant escala melhor, desde que o isolamento seja garantido.
- **Isolamento em duas camadas.** Na camada de serviço, todo método recebe o `tenantId` e filtra por ele, e um registro de outro tenant responde 404, igual a um inexistente. No banco, as relações usam chaves estrangeiras compostas `(tenant_id, id)`. Se a aplicação errar, o PostgreSQL recusa a escrita.
- **Tempo:** agendamentos em UTC (`timestamptz`); horário de funcionamento como regra de relógio local ("abre às 08:00"), interpretada no fuso do consultório.
- **Testes contra um PostgreSQL de verdade,** sem mocks do banco. Cada teste cria seus próprios consultórios com nomes únicos, então a suíte nunca precisa apagar dados.

```mermaid
flowchart LR
    req[Chamada com tenantId] --> svc[Camada de serviço<br/>where tenantId = ...]
    svc -->|registro de outro tenant| nf[404 Resource not found]
    svc --> db[(PostgreSQL)]
    db -->|FK composta tenant_id, id| ok[Escrita aceita só<br/>dentro do mesmo tenant]
```

Trecho do schema (`apps/api/prisma/schema.prisma`):

```prisma
model Appointment {
  tenantId       String @map("tenant_id") @db.Uuid
  professionalId String @map("professional_id") @db.Uuid
  // ...
  professional Professional @relation(fields: [tenantId, professionalId], references: [tenantId, id], onDelete: NoAction)
}
```

E o teste que prova a camada do banco:

```ts
it('rejects an appointment that mixes records from two tenants', async () => {
  const crossTenant = prisma.appointment.create({
    data: { tenantId: practiceA.tenantId, professionalId: practiceB.professionalId, /* ... */ },
  });
  await expect(crossTenant).rejects.toMatchObject({ code: 'P2003' });
});
```

## Dificuldades reais e como foram resolvidas

1. **"Unknown argument `tenantId`" em escritas aninhadas.** Ao criar um profissional já com seus serviços e horários, passei o `tenantId` também nos registros filhos, e o Prisma recusou. Com a relação composta, o filho herda o `tenantId` do pai. Tirei o campo dos filhos e deixei um comentário explicando o motivo.
2. **RESTRICT ou NO ACTION.** Revisando a migration gerada, percebi um conflito: apagar um consultório apaga em cascata profissionais e agendamentos ao mesmo tempo, mas o agendamento usava `ON DELETE RESTRICT` para o profissional. O RESTRICT verifica na hora, e a exclusão poderia falhar dependendo da ordem. Troquei para `NO ACTION`, que verifica no fim do comando, e criei um teste que apaga um consultório e confere que o outro continua intacto.
3. **`prisma generate` exigindo banco.** No Prisma 7, a URL do banco fica no `prisma.config.ts`. Com o helper `env('DATABASE_URL')`, qualquer comando falhava sem a variável, inclusive o `generate`, que não precisa de banco e roda no build do Docker. Passei a ler `process.env.DATABASE_URL` como opcional; os comandos que precisam de conexão continuam falhando com mensagem clara.
4. **O CI pegou o que a minha máquina escondia.** Rodando o pipeline num clone limpo, o `prettier --check` reprovou 16 arquivos do client gerado pelo Prisma. Localmente eles tinham sido formatados sem eu perceber. Adicionei um `.prettierignore` para a pasta gerada.
5. **pnpm 12 bloqueia scripts de instalação.** O Prisma e o esbuild (usado pelo tsx) precisam rodar scripts na instalação, e o pnpm 12 bloqueia isso por padrão. Liberei só esses pacotes, de forma explícita, no `pnpm-workspace.yaml`.
6. **O primeiro push real derrubou o CI em 4 segundos.** O job do serviço de IA usava `astral-sh/setup-uv@v10`, mas essa action não publica tag flutuante de versão maior, só tags exatas como `v10.4.2`. Nenhum lint de workflow pega isso; só o GitHub, ao resolver a action. Fixei a action pelo SHA do commit da `v10.4.2`, como o próprio projeto recomenda, o que também protege contra tag reescrita.

## Resultado

- API: 26 testes unitários e 12 e2e passando, incluindo 10 de isolamento entre tenants. Lint, format, typecheck e build limpos.
- Um teste de mutação manual confirmou que a suíte pega o erro: removendo o filtro de tenant da listagem de serviços, o teste de isolamento falha.
- `docker compose up` roda o job `migrate`, sobe a API com `/health` checando o banco, e o seed carrega a Clínica Vida Serena e a Odonto Sorriso Claro.

## Rascunho de post para o LinkedIn

> Dois consultórios no mesmo banco de dados. Um não pode ver a agenda do outro, nem se o código tiver bug.
>
> No episódio 2 do Slotwise, meu SaaS de agendamento multi-tenant, resolvi isso em duas camadas:
>
> 1. Na aplicação, todo acesso recebe o tenantId. Registro de outro consultório responde 404, igual a um inexistente, para não revelar que o id existe.
> 2. No banco, as relações usam chave estrangeira composta (tenant_id, id). Se alguém tentar marcar uma consulta da Clínica A com um médico da Clínica B, o PostgreSQL recusa.
>
> Os testes rodam contra um PostgreSQL real e provam as duas camadas. Fiz até o teste ao contrário: tirei o filtro de tenant de uma consulta e a suíte quebrou, como deveria.
>
> Também aprendi que:
> • No Prisma 7, registros aninhados herdam o tenant do pai pela relação composta.
> • ON DELETE RESTRICT e NO ACTION não são a mesma coisa quando há cascata.
> • Rodar o CI num clone limpo pega o que a sua máquina esconde.
>
> Próximo episódio: autenticação com JWT, refresh token rotativo e papéis.
>
> Como você garante isolamento entre clientes nos seus sistemas?
