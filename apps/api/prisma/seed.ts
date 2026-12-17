/**
 * Development seed: two fictitious medical practices (tenants).
 * Every name, e-mail and phone-free record here is invented; e-mails use the
 * reserved example.com domain. Re-running the seed replaces these two tenants only.
 */
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, Role } from '../src/generated/prisma/client.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is not set');
}
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: databaseUrl }),
});

// Brazil has had no daylight saving time since 2019, so São Paulo is UTC-03:00.
// Phase 4 replaces this with timezone-aware scheduling rules.
const SAO_PAULO_OFFSET = '-03:00';

interface PracticeSeed {
  slug: string;
  name: string;
  services: {
    name: string;
    description: string;
    durationMinutes: number;
    priceCents: number;
  }[];
  professionals: { name: string; specialty: string; services: string[] }[];
  staff: { name: string; email: string; role: Role }[];
  patients: { name: string; email: string }[];
  /** Monday appointments: professional, patient and service by name, local time. */
  bookings: {
    professional: string;
    patient: string;
    service: string;
    at: string;
  }[];
}

const practices: PracticeSeed[] = [
  {
    slug: 'clinica-vida-serena',
    name: 'Clínica Vida Serena',
    services: [
      {
        name: 'Consulta clínica geral',
        description: 'Primeira consulta com clínico geral.',
        durationMinutes: 30,
        priceCents: 25000,
      },
      {
        name: 'Retorno',
        description: 'Retorno em até 30 dias após a consulta.',
        durationMinutes: 20,
        priceCents: 0,
      },
      {
        name: 'Check-up anual',
        description: 'Avaliação completa com pedido de exames.',
        durationMinutes: 60,
        priceCents: 45000,
      },
    ],
    professionals: [
      {
        name: 'Dra. Lívia Andrade Montes',
        specialty: 'Clínica geral',
        services: ['Consulta clínica geral', 'Retorno', 'Check-up anual'],
      },
      {
        name: 'Dr. Otávio Ramalho Siqueira',
        specialty: 'Clínica geral',
        services: ['Consulta clínica geral', 'Retorno'],
      },
    ],
    staff: [
      {
        name: 'Marta Figueiredo Lins',
        email: 'gestao@vidaserena.example.com',
        role: Role.OWNER,
      },
      {
        name: 'Caio Brandão Teles',
        email: 'recepcao@vidaserena.example.com',
        role: Role.STAFF,
      },
    ],
    patients: [
      {
        name: 'Paciente Exemplo Um',
        email: 'paciente1@vidaserena.example.com',
      },
      {
        name: 'Paciente Exemplo Dois',
        email: 'paciente2@vidaserena.example.com',
      },
    ],
    bookings: [
      {
        professional: 'Dra. Lívia Andrade Montes',
        patient: 'Paciente Exemplo Um',
        service: 'Consulta clínica geral',
        at: '09:00',
      },
      {
        professional: 'Dra. Lívia Andrade Montes',
        patient: 'Paciente Exemplo Dois',
        service: 'Check-up anual',
        at: '10:00',
      },
      {
        professional: 'Dr. Otávio Ramalho Siqueira',
        patient: 'Paciente Exemplo Um',
        service: 'Retorno',
        at: '14:00',
      },
    ],
  },
  {
    slug: 'odonto-sorriso-claro',
    name: 'Odonto Sorriso Claro',
    services: [
      {
        name: 'Avaliação odontológica',
        description: 'Avaliação inicial e plano de tratamento.',
        durationMinutes: 40,
        priceCents: 15000,
      },
      {
        name: 'Limpeza',
        description: 'Profilaxia e remoção de tártaro.',
        durationMinutes: 50,
        priceCents: 22000,
      },
      {
        name: 'Clareamento',
        description: 'Sessão de clareamento em consultório.',
        durationMinutes: 60,
        priceCents: 60000,
      },
    ],
    professionals: [
      {
        name: 'Dra. Beatriz Valença Prado',
        specialty: 'Odontologia geral',
        services: ['Avaliação odontológica', 'Limpeza'],
      },
      {
        name: 'Dr. Renan Calixto Moura',
        specialty: 'Dentística',
        services: ['Avaliação odontológica', 'Clareamento'],
      },
    ],
    staff: [
      {
        name: 'Sílvia Nogueira Bastos',
        email: 'gestao@sorrisoclaro.example.com',
        role: Role.OWNER,
      },
    ],
    patients: [
      {
        name: 'Paciente Exemplo Três',
        email: 'paciente3@sorrisoclaro.example.com',
      },
      {
        name: 'Paciente Exemplo Quatro',
        email: 'paciente4@sorrisoclaro.example.com',
      },
    ],
    bookings: [
      {
        professional: 'Dra. Beatriz Valença Prado',
        patient: 'Paciente Exemplo Três',
        service: 'Avaliação odontológica',
        at: '09:00',
      },
      {
        professional: 'Dra. Beatriz Valença Prado',
        patient: 'Paciente Exemplo Quatro',
        service: 'Limpeza',
        at: '10:00',
      },
      {
        professional: 'Dr. Renan Calixto Moura',
        patient: 'Paciente Exemplo Três',
        service: 'Clareamento',
        at: '14:00',
      },
    ],
  },
];

/** Next Monday (in UTC calendar terms) as YYYY-MM-DD, so seeded appointments are in the future. */
function nextMonday(): string {
  const date = new Date();
  const daysAhead = (8 - date.getUTCDay()) % 7 || 7;
  date.setUTCDate(date.getUTCDate() + daysAhead);
  return date.toISOString().slice(0, 10);
}

function localTime(day: string, hhmm: string): Date {
  return new Date(`${day}T${hhmm}:00${SAO_PAULO_OFFSET}`);
}

/** Map lookup that fails loudly on a typo in the seed data. */
function lookup<T>(map: Map<string, T>, key: string): T {
  const value = map.get(key);
  if (value === undefined) {
    throw new Error(`Seed data references unknown "${key}"`);
  }
  return value;
}

async function seedPractice(seed: PracticeSeed, monday: string): Promise<void> {
  await prisma.tenant.deleteMany({ where: { slug: seed.slug } });

  const tenant = await prisma.tenant.create({
    data: { slug: seed.slug, name: seed.name },
  });
  const tenantId = tenant.id;

  const services = new Map<string, { id: string; durationMinutes: number }>();
  for (const service of seed.services) {
    const created = await prisma.service.create({
      data: { ...service, tenantId },
    });
    services.set(created.name, created);
  }

  const professionals = new Map<string, { id: string }>();
  for (const { services: names, ...professional } of seed.professionals) {
    const created = await prisma.professional.create({
      // Nested rows inherit tenantId from the parent through the composite relation.
      data: {
        ...professional,
        tenantId,
        services: {
          create: names.map((name) => ({
            serviceId: lookup(services, name).id,
          })),
        },
        // Monday to Friday, 08:00-12:00 and 13:00-18:00 local time.
        workingHours: {
          create: [1, 2, 3, 4, 5].flatMap((weekday) => [
            { weekday, startMinute: 8 * 60, endMinute: 12 * 60 },
            { weekday, startMinute: 13 * 60, endMinute: 18 * 60 },
          ]),
        },
      },
    });
    professionals.set(created.name, created);
  }

  await prisma.user.createMany({
    data: seed.staff.map((user) => ({ ...user, tenantId })),
  });
  const patients = new Map<string, { id: string }>();
  for (const patient of seed.patients) {
    const created = await prisma.user.create({
      data: { ...patient, role: Role.CUSTOMER, tenantId },
    });
    patients.set(created.name, created);
  }

  for (const booking of seed.bookings) {
    const service = lookup(services, booking.service);
    const startsAt = localTime(monday, booking.at);
    await prisma.appointment.create({
      data: {
        tenantId,
        professionalId: lookup(professionals, booking.professional).id,
        serviceId: service.id,
        customerId: lookup(patients, booking.patient).id,
        startsAt,
        endsAt: new Date(startsAt.getTime() + service.durationMinutes * 60_000),
      },
    });
  }
  console.log(
    `Seeded ${seed.name}: ${String(services.size)} services, ` +
      `${String(professionals.size)} professionals, ${String(seed.bookings.length)} appointments`,
  );
}

async function main(): Promise<void> {
  const monday = nextMonday();
  for (const practice of practices) {
    await seedPractice(practice, monday);
  }
}

try {
  await main();
} finally {
  await prisma.$disconnect();
}
