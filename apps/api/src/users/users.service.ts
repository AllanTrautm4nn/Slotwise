import { Injectable, NotFoundException } from '@nestjs/common';
import {
  type Page,
  type PageRequest,
  resolvePage,
  toPage,
} from '../common/pagination.js';
import { mapPrismaErrors } from '../common/prisma-errors.js';
import type { Role, User } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface CreateUserInput {
  name: string;
  email: string;
  role: Role;
}

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    tenantId: string,
    request?: PageRequest & { role?: Role },
  ): Promise<Page<User>> {
    const paging = resolvePage(request);
    const where = { tenantId, role: request?.role };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        orderBy: { name: 'asc' },
        skip: paging.skip,
        take: paging.take,
      }),
      this.prisma.user.count({ where }),
    ]);
    return toPage(items, total, paging);
  }

  async findById(tenantId: string, id: string): Promise<User> {
    const user = await this.prisma.user.findUnique({
      where: { tenantId_id: { tenantId, id } },
    });
    if (!user) {
      throw new NotFoundException('Resource not found');
    }
    return user;
  }

  create(tenantId: string, input: CreateUserInput): Promise<User> {
    return mapPrismaErrors(
      this.prisma.user.create({
        data: { ...input, email: input.email.toLowerCase(), tenantId },
      }),
    );
  }
}
