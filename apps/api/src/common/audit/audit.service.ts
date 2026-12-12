import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(params: {
    brandId?: string | null;
    userId?: string | null;
    action: string;
    entity: string;
    entityId?: string | null;
    detail?: Record<string, unknown>;
    ip?: string | null;
  }) {
    try {
      await this.prisma.auditLog.create({
        data: {
          brandId: params.brandId ?? null,
          userId: params.userId ?? null,
          action: params.action,
          entity: params.entity,
          entityId: params.entityId ?? null,
          detail: (params.detail ?? undefined) as Prisma.InputJsonValue | undefined,
          ip: params.ip ?? null,
        },
      });
    } catch {
      // Audit logging should not break primary flow
    }
  }
}
