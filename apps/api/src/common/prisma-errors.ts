import {
  ConflictException,
  NotFoundException,
  type HttpException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';

/**
 * Translates known Prisma errors into HTTP exceptions with generic messages.
 * A missing row and a row owned by another tenant both become 404, so callers
 * cannot probe for other tenants' ids.
 */
export function toHttpException(error: unknown): unknown {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) {
    return error;
  }
  const mapped: Record<string, () => HttpException> = {
    // Record to update or delete not found.
    P2025: () => new NotFoundException('Resource not found'),
    // Foreign key violation: the referenced row does not exist in this tenant.
    P2003: () => new NotFoundException('Related resource not found'),
    // Unique constraint violation.
    P2002: () => new ConflictException('Resource already exists'),
  };
  return mapped[error.code]?.() ?? error;
}

export async function mapPrismaErrors<T>(operation: Promise<T>): Promise<T> {
  try {
    return await operation;
  } catch (error) {
    throw toHttpException(error);
  }
}
