import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

export function unavailable(brand: { status: string; expiresAt: Date | null } | null) {
  if (!brand) return false;
  return brand.status !== 'ACTIVE' || !!(brand.expiresAt && brand.expiresAt <= new Date());
}

export function hashPassword(password: string) {
  if (typeof password !== 'string' || password.trim().length < 8 || Buffer.byteLength(password) > 72)
    throw new BadRequestException('密码至少 8 位，最多 72 字节');
  return bcrypt.hash(password, 10);
}

export function accountError(e: unknown): never {
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    if (e.code === 'P2002') throw new ConflictException('账号、品牌标识或码前缀已被使用');
    if (e.code === 'P2034') throw new ConflictException('数据已发生变化，请刷新后重试');
  }
  throw e;
}
