import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { AppointmentsService } from '../src/appointments/appointments.service.js';
import {
  Prisma,
  Role,
  type PrismaClient,
} from '../src/generated/prisma/client.js';
import { ProfessionalsService } from '../src/professionals/professionals.service.js';
import { ServicesService } from '../src/services/services.service.js';
import { UsersService } from '../src/users/users.service.js';
import {
  createPractice,
  createTestPrisma,
  type PracticeFixture,
} from './support/fixtures.js';

describe('Tenant isolation', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaClient;
  let services: ServicesService;
  let professionals: ProfessionalsService;
  let users: UsersService;
  let appointments: AppointmentsService;
  let practiceA: PracticeFixture;
  let practiceB: PracticeFixture;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    services = moduleRef.get(ServicesService);
    professionals = moduleRef.get(ProfessionalsService);
    users = moduleRef.get(UsersService);
    appointments = moduleRef.get(AppointmentsService);
    prisma = createTestPrisma();
  });

  beforeEach(async () => {
    practiceA = await createPractice(prisma, 'alfa');
    practiceB = await createPractice(prisma, 'beta');
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await moduleRef.close();
  });

  describe('service layer', () => {
    it('lists only the services of the requesting tenant', async () => {
      const page = await services.list(practiceA.tenantId);

      expect(page.items.map((s) => s.id)).toEqual([practiceA.serviceId]);
      expect(page.total).toBe(1);
    });

    it('returns 404 when reading a service of another tenant', async () => {
      await expect(
        services.findById(practiceA.tenantId, practiceB.serviceId),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('returns 404 and changes nothing when updating a service of another tenant', async () => {
      await expect(
        services.update(practiceA.tenantId, practiceB.serviceId, {
          priceCents: 1,
        }),
      ).rejects.toBeInstanceOf(NotFoundException);

      const untouched = await services.findById(
        practiceB.tenantId,
        practiceB.serviceId,
      );
      expect(untouched.priceCents).toBe(20000);
    });

    it('rejects linking a professional to a service of another tenant', async () => {
      await expect(
        professionals.create(practiceA.tenantId, {
          name: 'Profissional cruzado',
          serviceIds: [practiceB.serviceId],
        }),
      ).rejects.toBeInstanceOf(NotFoundException);

      const page = await professionals.list(practiceA.tenantId);
      expect(page.items.map((p) => p.name)).not.toContain(
        'Profissional cruzado',
      );
    });

    it('lists and reads professionals only inside the tenant', async () => {
      const page = await professionals.list(practiceA.tenantId);
      expect(page.items).toHaveLength(1);
      expect(page.items[0]?.serviceIds).toEqual([practiceA.serviceId]);

      await expect(
        professionals.findById(practiceA.tenantId, practiceB.professionalId),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('keeps users and appointments inside the tenant', async () => {
      await expect(
        users.findById(practiceA.tenantId, practiceB.customerId),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(
        appointments.findById(practiceA.tenantId, practiceB.appointmentId),
      ).rejects.toBeInstanceOf(NotFoundException);

      const list = await appointments.list(practiceA.tenantId);
      expect(list.items.map((a) => a.id)).toEqual([practiceA.appointmentId]);
    });

    it('allows the same e-mail in two tenants but not twice in one', async () => {
      const email = 'mesmo.email@example.com';
      await users.create(practiceA.tenantId, {
        name: 'Pessoa A',
        email,
        role: Role.CUSTOMER,
      });
      await users.create(practiceB.tenantId, {
        name: 'Pessoa B',
        email,
        role: Role.CUSTOMER,
      });

      await expect(
        users.create(practiceA.tenantId, {
          name: 'Pessoa A de novo',
          email: email.toUpperCase(),
          role: Role.CUSTOMER,
        }),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('database layer (composite foreign keys)', () => {
    it('rejects an appointment that mixes records from two tenants', async () => {
      const startsAt = new Date('2030-01-08T12:00:00Z');
      const crossTenant = prisma.appointment.create({
        data: {
          tenantId: practiceA.tenantId,
          professionalId: practiceB.professionalId,
          serviceId: practiceA.serviceId,
          customerId: practiceA.customerId,
          startsAt,
          endsAt: new Date(startsAt.getTime() + 30 * 60_000),
        },
      });

      await expect(crossTenant).rejects.toMatchObject({ code: 'P2003' });
    });

    it('enforces CHECK constraints the ORM cannot express', async () => {
      const invalid = prisma.service.create({
        data: {
          tenantId: practiceA.tenantId,
          name: 'Duração zero',
          durationMinutes: 0,
          priceCents: 0,
        },
      });

      await expect(invalid).rejects.toBeInstanceOf(
        Prisma.PrismaClientKnownRequestError,
      );
    });

    it('deletes all data of a tenant and nothing else', async () => {
      await prisma.tenant.delete({ where: { id: practiceA.tenantId } });

      expect(
        await prisma.appointment.count({
          where: { tenantId: practiceA.tenantId },
        }),
      ).toBe(0);
      expect(
        await prisma.appointment.count({
          where: { tenantId: practiceB.tenantId },
        }),
      ).toBe(1);
    });
  });
});
