import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  log(params: {
    orgId?: string | null;
    userId?: string | null;
    action: string;
    entity: string;
    entityId?: string | null;
    diff?: unknown;
  }) {
    return this.prisma.auditLog.create({
      data: {
        orgId: params.orgId ?? null,
        userId: params.userId ?? null,
        action: params.action,
        entity: params.entity,
        entityId: params.entityId ?? null,
        diff: params.diff as any,
      },
    });
  }
}
