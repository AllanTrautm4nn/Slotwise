import { Injectable, NotFoundException } from '@nestjs/common';
import { mapPrismaErrors } from '../common/prisma-errors.js';
import type { Tenant } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface CreateTenantInput {
  name: string;
  slug: string;
  timezone?: string;
}

@Injectable()
export class TenantsService {
  constructor(private readonly prisma: PrismaService) {}

  create(input: CreateTenantInput): Promise<Tenant> {
    return mapPrismaErrors(this.prisma.tenant.create({ data: input }));
  }

  async findById(id: string): Promise<Tenant> {
    const tenant = await this.prisma.tenant.findUnique({ where: { id } });
    if (!tenant) {
      throw new NotFoundException('Resource not found');
    }
    return tenant;
  }
}
