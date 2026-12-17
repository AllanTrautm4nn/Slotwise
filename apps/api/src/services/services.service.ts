import { Injectable, NotFoundException } from '@nestjs/common';
import {
  type Page,
  type PageRequest,
  resolvePage,
  toPage,
} from '../common/pagination.js';
import { mapPrismaErrors } from '../common/prisma-errors.js';
import type { Service } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface CreateServiceInput {
  name: string;
  description?: string;
  durationMinutes: number;
  priceCents: number;
}

export type UpdateServiceInput = Partial<CreateServiceInput> & {
  active?: boolean;
};

/** Services offered by a tenant (consultation, follow-up...). Every query is tenant-scoped. */
@Injectable()
export class ServicesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(tenantId: string, request?: PageRequest): Promise<Page<Service>> {
    const paging = resolvePage(request);
    const where = { tenantId };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.service.findMany({
        where,
        orderBy: { name: 'asc' },
        skip: paging.skip,
        take: paging.take,
      }),
      this.prisma.service.count({ where }),
    ]);
    return toPage(items, total, paging);
  }

  async findById(tenantId: string, id: string): Promise<Service> {
    const service = await this.prisma.service.findUnique({
      where: { tenantId_id: { tenantId, id } },
    });
    if (!service) {
      throw new NotFoundException('Resource not found');
    }
    return service;
  }

  create(tenantId: string, input: CreateServiceInput): Promise<Service> {
    return mapPrismaErrors(
      this.prisma.service.create({ data: { ...input, tenantId } }),
    );
  }

  update(
    tenantId: string,
    id: string,
    input: UpdateServiceInput,
  ): Promise<Service> {
    return mapPrismaErrors(
      this.prisma.service.update({
        where: { tenantId_id: { tenantId, id } },
        data: input,
      }),
    );
  }
}
