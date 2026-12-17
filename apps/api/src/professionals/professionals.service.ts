import { Injectable, NotFoundException } from '@nestjs/common';
import {
  type Page,
  type PageRequest,
  resolvePage,
  toPage,
} from '../common/pagination.js';
import { mapPrismaErrors } from '../common/prisma-errors.js';
import type { Professional } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface CreateProfessionalInput {
  name: string;
  specialty?: string;
  /** Services this professional performs; they must belong to the same tenant. */
  serviceIds?: string[];
}

export type ProfessionalWithServices = Professional & { serviceIds: string[] };

const withServiceIds = {
  services: { select: { serviceId: true } },
} as const;

function flatten(
  professional: Professional & { services: { serviceId: string }[] },
): ProfessionalWithServices {
  const { services, ...rest } = professional;
  return { ...rest, serviceIds: services.map((s) => s.serviceId) };
}

@Injectable()
export class ProfessionalsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    tenantId: string,
    request?: PageRequest,
  ): Promise<Page<ProfessionalWithServices>> {
    const paging = resolvePage(request);
    const where = { tenantId };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.professional.findMany({
        where,
        include: withServiceIds,
        orderBy: { name: 'asc' },
        skip: paging.skip,
        take: paging.take,
      }),
      this.prisma.professional.count({ where }),
    ]);
    return toPage(items.map(flatten), total, paging);
  }

  async findById(
    tenantId: string,
    id: string,
  ): Promise<ProfessionalWithServices> {
    const professional = await this.prisma.professional.findUnique({
      where: { tenantId_id: { tenantId, id } },
      include: withServiceIds,
    });
    if (!professional) {
      throw new NotFoundException('Resource not found');
    }
    return flatten(professional);
  }

  async create(
    tenantId: string,
    { serviceIds = [], ...input }: CreateProfessionalInput,
  ): Promise<ProfessionalWithServices> {
    // The composite foreign key (tenant_id, service_id) makes the database reject
    // a service from another tenant, even if a caller skips validation.
    const professional = await mapPrismaErrors(
      this.prisma.professional.create({
        data: {
          ...input,
          tenantId,
          services: {
            create: serviceIds.map((serviceId) => ({ serviceId })),
          },
        },
        include: withServiceIds,
      }),
    );
    return flatten(professional);
  }
}
