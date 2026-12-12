import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../../common/prisma/prisma.service';
import { CASE_ROLES, STAFF_ROLES, RolesGuard, BrandScopeGuard, JwtAuthGuard } from '../../common/auth/auth.guards';
import { Roles, AuthUser, CurrentUser } from '../../common/auth/auth.decorators';

@ApiTags('Admin Dashboard')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, BrandScopeGuard, RolesGuard)
@Roles(...STAFF_ROLES)
@Controller('admin/dashboard')
export class DashboardController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async getDashboard(@CurrentUser() user: AuthUser) {
    const brandId = user.brandId!;
    const now = new Date();
    const since7d = new Date(now.getTime() - 7 * 86400 * 1000);
    const since14d = new Date(now.getTime() - 14 * 86400 * 1000);

    const [
      totalCodes,
      activeCodes,
      badCodes,
      totalScans,
      scans7d,
      crossRegionScans,
      pendingAppeals,
      scans14d,
      recentScans,
      openAppeals,
      batches,
      provinceGroup,
    ] = await Promise.all([
      this.prisma.traceCode.count({ where: { brandId } }),
      this.prisma.traceCode.count({ where: { brandId, status: 'ACTIVE' } }),
      this.prisma.traceCode.count({ where: { brandId, status: { in: ['FROZEN', 'VOID'] } } }),
      this.prisma.scanLog.count({ where: { brandId } }),
      this.prisma.scanLog.count({ where: { brandId, at: { gte: since7d } } }),
      this.prisma.scanLog.count({ where: { brandId, isCrossRegion: true } }),
      this.prisma.appeal.count({ where: { brandId, status: { not: 'RESOLVED' } } }),
      this.prisma.scanLog.findMany({
        where: { brandId, at: { gte: since14d } },
        select: { at: true },
      }),
      this.prisma.scanLog.findMany({
        where: { brandId },
        orderBy: { at: 'desc' },
        take: 6,
        include: { traceCode: { select: { product: { select: { name: true } } } } },
      }),
      this.prisma.appeal.findMany({
        where: { brandId, status: { not: 'RESOLVED' } },
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
      this.prisma.batch.findMany({
        where: { brandId },
        orderBy: { createdAt: 'desc' },
        take: 6,
        include: {
          product: { select: { name: true } },
          _count: { select: { codes: true } },
        },
      }),
      this.prisma.scanLog.groupBy({
        by: ['province'],
        where: { brandId, province: { not: null } },
        _count: { id: true },
        orderBy: { _count: { id: 'desc' } },
        take: 10,
      }),
    ]);

    // Build 14-day buckets
    const trend: { label: string; count: number }[] = [];
    for (let i = 13; i >= 0; i--) {
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      start.setDate(start.getDate() - i);
      const end = new Date(start);
      end.setDate(start.getDate() + 1);
      const count = scans14d.filter((s) => s.at >= start && s.at < end).length;
      const label = `${start.getMonth() + 1}-${String(start.getDate()).padStart(2, '0')}`;
      trend.push({ label, count });
    }

    return {
      kpis: {
        totalCodes,
        activeCodes,
        badCodes,
        totalScans,
        scans7d,
        crossRegionScans,
        pendingAppeals,
      },
      trend,
      provinces: provinceGroup.map((g) => ({
        province: g.province || '未知',
        count: g._count.id,
      })),
      recentScans: recentScans.map((s) => ({
        id: s.id,
        code: s.code,
        at: s.at,
        city: s.city,
        province: s.province,
        isCrossRegion: s.isCrossRegion,
        productName: s.traceCode?.product?.name || '未知产品',
      })),
      openAppeals: CASE_ROLES.includes(user.role) ? openAppeals : [],
      batches: batches.map((b) => ({
        id: b.id,
        code: b.code,
        factory: b.factory,
        productName: b.product?.name || '未知产品',
        codeCount: b._count.codes,
      })),
    };
  }
}
