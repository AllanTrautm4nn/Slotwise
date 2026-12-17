import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { mapPrismaErrors, toHttpException } from './prisma-errors.js';

function prismaError(code: string) {
  return new Prisma.PrismaClientKnownRequestError('internal detail', {
    code,
    clientVersion: 'test',
  });
}

describe('toHttpException', () => {
  it.each([
    ['P2025', NotFoundException],
    ['P2003', NotFoundException],
    ['P2002', ConflictException],
  ])('maps %s', (code, expected) => {
    expect(toHttpException(prismaError(code))).toBeInstanceOf(expected);
  });

  it('does not leak the database message', () => {
    const mapped = toHttpException(prismaError('P2025')) as NotFoundException;
    expect(mapped.message).not.toContain('internal detail');
  });

  it('passes unknown errors through', () => {
    const unknown = prismaError('P9999');
    expect(toHttpException(unknown)).toBe(unknown);
    const plain = new Error('boom');
    expect(toHttpException(plain)).toBe(plain);
  });
});

describe('mapPrismaErrors', () => {
  it('returns the result when the operation succeeds', async () => {
    await expect(mapPrismaErrors(Promise.resolve(42))).resolves.toBe(42);
  });

  it('rejects with the mapped exception', async () => {
    await expect(
      mapPrismaErrors(Promise.reject(prismaError('P2002'))),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
