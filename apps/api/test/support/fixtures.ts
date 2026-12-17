import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, Role } from '../../src/generated/prisma/client.js';

/** Direct database access for arranging data, bypassing the services under test. */
export function createTestPrisma(): PrismaClient {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is not set for tests');
  }
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

export interface PracticeFixture {
  tenantId: string;
  serviceId: string;
  professionalId: string;
  customerId: string;
  appointmentId: string;
}

/** Creates a fictitious practice with one of each business record. */
export async function createPractice(
  prisma: PrismaClient,
  label: string,
): Promise<PracticeFixture> {
  const suffix = randomUUID().slice(0, 8);
  const tenant = await prisma.tenant.create({
    data: { name: `Consultório ${label}`, slug: `${label}-${suffix}` },
  });
  const service = await prisma.service.create({
    data: {
      tenantId: tenant.id,
      name: `Consulta ${label}`,
      durationMinutes: 30,
      priceCents: 20000,
    },
  });
  const professional = await prisma.professional.create({
    data: {
      tenantId: tenant.id,
      name: `Profissional ${label}`,
      services: { create: [{ serviceId: service.id }] },
    },
  });
  const customer = await prisma.user.create({
    data: {
      tenantId: tenant.id,
      name: `Paciente ${label}`,
      email: `paciente-${suffix}@example.com`,
      role: Role.CUSTOMER,
    },
  });
  const startsAt = new Date('2030-01-07T12:00:00Z');
  const appointment = await prisma.appointment.create({
    data: {
      tenantId: tenant.id,
      professionalId: professional.id,
      serviceId: service.id,
      customerId: customer.id,
      startsAt,
      endsAt: new Date(startsAt.getTime() + 30 * 60_000),
    },
  });
  return {
    tenantId: tenant.id,
    serviceId: service.id,
    professionalId: professional.id,
    customerId: customer.id,
    appointmentId: appointment.id,
  };
}
