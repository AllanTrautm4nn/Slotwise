# Episode 02: Data and multi-tenancy

[English](episodio-02-dados-e-multi-tenancy.md) | [Português](../../pt/build-in-public/episodio-02-dados-e-multi-tenancy.md)

## The problem of this phase

Several medical practices share the same database. One practice's schedule and patients must never show up for another, not even because of a bug. This phase creates the data model (tenants, users, services, professionals, working hours, time off and appointments), the migrations, a fictitious seed with two practices and the tests that prove isolation.

## The technical decision and why

- **Shared schema with `tenant_id` on every business table.** A database per customer would give strong isolation, but it is expensive to run for small practices. A shared schema with a tenant column scales better, as long as isolation is guaranteed.
- **Isolation in two layers.** In the service layer, every method receives `tenantId` and filters by it, and a record of another tenant answers 404, the same as a missing one. In the database, relations use composite foreign keys `(tenant_id, id)`. If the application gets it wrong, PostgreSQL refuses the write.
- **Time:** appointments in UTC (`timestamptz`); opening hours as a local wall-clock rule ("opens at 08:00"), interpreted in the practice's timezone.
- **Tests against a real PostgreSQL,** with no database mocks. Each test creates its own uniquely named practices, so the suite never needs to wipe data.

```mermaid
flowchart LR
    req[Call with tenantId] --> svc[Service layer<br/>where tenantId = ...]
    svc -->|record of another tenant| nf[404 Resource not found]
    svc --> db[(PostgreSQL)]
    db -->|composite FK tenant_id, id| ok[Writes accepted only<br/>inside the same tenant]
```

Schema excerpt (`apps/api/prisma/schema.prisma`):

```prisma
model Appointment {
  tenantId       String @map("tenant_id") @db.Uuid
  professionalId String @map("professional_id") @db.Uuid
  // ...
  professional Professional @relation(fields: [tenantId, professionalId], references: [tenantId, id], onDelete: NoAction)
}
```

And the test that proves the database layer:

```ts
it('rejects an appointment that mixes records from two tenants', async () => {
  const crossTenant = prisma.appointment.create({
    data: { tenantId: practiceA.tenantId, professionalId: practiceB.professionalId, /* ... */ },
  });
  await expect(crossTenant).rejects.toMatchObject({ code: 'P2003' });
});
```

## Real difficulties and how they were solved

1. **"Unknown argument `tenantId`" in nested writes.** When creating a professional together with their services and working hours, I also passed `tenantId` to the child records, and Prisma refused. With a composite relation, the child inherits `tenantId` from the parent. I removed the field from the children and left a comment explaining why.
2. **RESTRICT or NO ACTION.** Reviewing the generated migration, I noticed a conflict: deleting a practice cascades to professionals and appointments at the same time, but the appointment used `ON DELETE RESTRICT` towards the professional. RESTRICT checks immediately, so the delete could fail depending on the order. I switched to `NO ACTION`, which checks at the end of the statement, and added a test that deletes one practice and checks that the other stays intact.
3. **`prisma generate` demanding a database.** In Prisma 7, the database URL lives in `prisma.config.ts`. With the `env('DATABASE_URL')` helper, every command failed without the variable, including `generate`, which needs no database and runs in the Docker build. I now read `process.env.DATABASE_URL` as optional; commands that need a connection still fail with a clear message.
4. **CI caught what my machine was hiding.** Running the pipeline on a clean clone, `prettier --check` rejected 16 files of the Prisma-generated client. Locally they had been formatted without me noticing. I added a `.prettierignore` for the generated folder.
5. **pnpm 12 blocks install scripts.** Prisma and esbuild (used by tsx) need to run scripts on install, and pnpm 12 blocks that by default. I allowed only those packages, explicitly, in `pnpm-workspace.yaml`.
6. **The first real push broke CI in 4 seconds.** The AI service job used `astral-sh/setup-uv@v10`, but that action publishes no floating major tag, only exact tags such as `v10.4.2`. No workflow linter catches this; only GitHub does, when it resolves the action. I pinned the action to the commit SHA of `v10.4.2`, as the project itself recommends, which also protects against a rewritten tag.

## Result

- API: 26 unit tests and 12 e2e tests passing, including 10 on tenant isolation. Lint, format, typecheck and build clean.
- A manual mutation test confirmed the suite catches the bug: removing the tenant filter from the service listing makes the isolation test fail.
- `docker compose up` runs the `migrate` job, starts the API with `/health` checking the database, and the seed loads Clínica Vida Serena and Odonto Sorriso Claro.

## LinkedIn post draft

> Two medical practices in the same database. One cannot see the other's schedule, even if the code has a bug.
>
> In episode 2 of Slotwise, my multi-tenant scheduling SaaS, I solved this in two layers:
>
> 1. In the application, every access receives the tenantId. A record of another practice answers 404, the same as a missing one, so it never reveals that the id exists.
> 2. In the database, relations use a composite foreign key (tenant_id, id). If anyone tries to book Practice A's patient with Practice B's doctor, PostgreSQL refuses.
>
> The tests run against a real PostgreSQL and prove both layers. I even tested the tests: I removed the tenant filter from one query and the suite broke, as it should.
>
> I also learned that:
> • In Prisma 7, nested records inherit the tenant from the parent through the composite relation.
> • ON DELETE RESTRICT and NO ACTION are not the same thing when cascades are involved.
> • Running CI on a clean clone catches what your machine hides.
>
> Next episode: authentication with JWT, rotating refresh tokens and roles.
>
> How do you guarantee isolation between customers in your systems?
