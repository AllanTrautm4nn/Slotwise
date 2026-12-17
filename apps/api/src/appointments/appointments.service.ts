import { Injectable, NotFoundException } from '@nestjs/common';
import {
  type Page,
  type PageRequest,
  resolvePage,
  toPage,
} from '../common/pagination.js';
import type { Appointment } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Read side of appointments. Booking and its conflict rules arrive in phase 4. */
@Injectable()
export class AppointmentsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    tenantId: string,
    request?: PageRequest & { professionalId?: string },
  ): Promise<Page<Appointment>> {
    const paging = resolvePage(request);
    const where = { tenantId, professionalId: request?.professionalId };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.appointment.findMany({
        where,
        orderBy: { startsAt: 'asc' },
        skip: paging.skip,
        take: paging.take,
      }),
      this.prisma.appointment.count({ where }),
    ]);
    return toPage(items, total, paging);
  }

  async findById(tenantId: string, id: string): Promise<Appointment> {
    const appointment = await this.prisma.appointment.findFirst({
      where: { tenantId, id },
    });
    if (!appointment) {
      throw new NotFoundException('Resource not found');
    }
    return appointment;
  }
}
