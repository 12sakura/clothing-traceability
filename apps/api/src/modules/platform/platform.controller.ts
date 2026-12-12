import { brandOwner } from '../../common/auth/workspaces';
import { codeYearStart } from '../../common/quotas';
import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ApplicationStatus, BrandStatus, UserRole } from '@prisma/client';
import { accountError, hashPassword } from '../../common/auth/brand-accounts';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.service';
import { JwtAuthGuard, RolesGuard } from '../../common/auth/auth.guards';
import { AuthUser, CurrentUser, extractClientIp, Roles } from '../../common/auth/auth.decorators';

@ApiTags('Platform')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.PLATFORM_ADMIN)
@Controller('platform')
export class PlatformController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get('stats')
  async stats() {
    const since7d = new Date(Date.now() - 7 * 86400 * 1000);
    const [brandCount, activeBrands, pendingApps, totalCodes, totalScans, scans7d, crossRegionScans, pendingAppeals, recentApps, topBrands] =
      await Promise.all([
        this.prisma.brand.count(),
        this.prisma.brand.count({ where: { status: BrandStatus.ACTIVE, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] } }),
        this.prisma.brandApplication.count({ where: { status: ApplicationStatus.PENDING } }),
        this.prisma.traceCode.count(),
        this.prisma.scanLog.count(),
        this.prisma.scanLog.count({ where: { at: { gte: since7d } } }),
        this.prisma.scanLog.count({ where: { isCrossRegion: true } }),
        this.prisma.appeal.count({ where: { status: { not: 'RESOLVED' } } }),
        this.prisma.brandApplication.findMany({
          where: { status: ApplicationStatus.PENDING },
          orderBy: { createdAt: 'desc' },
          take: 5,
        }),
        this.prisma.brand.findMany({
          orderBy: { createdAt: 'desc' },
          take: 8,
          include: {
            plan: { select: { name: true } },
            _count: { select: { products: true, codes: true, scans: true } },
          },
        }),
      ]);

    return {
      brandCount,
      activeBrands,
      pendingApps,
      totalCodes,
      totalScans,
      scans7d,
      crossRegionScans,
      pendingAppeals,
      recentApps,
      topBrands,
    };
  }

  @Get('codes')
  @Roles(UserRole.PLATFORM_ADMIN)
  async allCodes(@Query('q') q = '', @Query('brandId') brandId = '', @Query('page') page = '1') {
    const skip = (Math.min(10000000, Math.max(1, Math.floor(Number(page)) || 1)) - 1) * 20;
    const where = {
      ...(brandId ? { brandId } : {}),
      ...(q.trim() ? { code: { contains: q.trim().toUpperCase() } } : {}),
    };
    const [total, items] = await Promise.all([
      this.prisma.traceCode.count({ where }),
      this.prisma.traceCode.findMany({
        where, skip, take: 20, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { code: true, brandId: true, status: true, kind: true, createdAt: true,
          brand: { select: { name: true, isSelfOperated: true } },
          product: { select: { name: true } }, batch: { select: { code: true } },
          _count: { select: { scans: true } } },
      }),
    ]);
    return { total, items };
  }

  @Get('overview')
  @Roles(UserRole.PLATFORM_ADMIN)
  async overview() {
    const [brands, risks] = await Promise.all([
      this.prisma.brand.findMany({
        orderBy: { name: 'asc' },
        select: { id: true, name: true, codePrefix: true, expiresAt: true, status: true, isSelfOperated: true,
          _count: { select: { products: { where: { isArchived: false } }, batches: true, codes: true, reports: true,
            scans: true, dealers: true, logisticsEvents: true, appeals: { where: { status: { not: 'RESOLVED' } } } } } },
      }),
      this.prisma.scanLog.groupBy({ by: ['brandId'], where: { isCrossRegion: true }, _count: true }),
    ]);
    const counts = new Map(risks.map(r => [r.brandId, r._count]));
    return brands.map(({ _count, ...brand }) => ({ ...brand, totals: { ..._count,
      risks: counts.get(brand.id) ?? 0 } }));
  }

  @Get('brands')
  async listBrands(@Query('q') q?: string, @Query('status') status?: BrandStatus) {
    const where: any = {};
    if (status) where.status = status;
    if (q) {
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { slug: { contains: q, mode: 'insensitive' } },
        { codePrefix: { contains: q, mode: 'insensitive' } },
      ];
    }
    const brands = await this.prisma.brand.findMany({
      where,
      orderBy: [{ isSelfOperated: 'desc' }, { createdAt: 'desc' }],
      include: {
        users: brandOwner,
        plan: { select: { id: true, name: true, code: true } },
        _count: { select: { products: true, batches: true, codes: { where: { createdAt: { gte: codeYearStart() } } }, scans: true } },
      },
    });
    const selfIds = brands.filter(b => b.isSelfOperated).map(b => b.id);
    const locked = selfIds.length ? await this.prisma.traceCode.groupBy({
      by: ['brandId'], where: { brandId: { in: selfIds } },
    }) : [];
    return brands.map(({ users, quotaUsers, ...b }) => ({ ...b, adminUsername: b.isSelfOperated ? null : users[0]?.username ?? null,
      identifiersLocked: !b.isSelfOperated || locked.some(r => r.brandId === b.id) }));
  }

  @Patch('brands/:id/password')
  async resetPassword(@Param('id') brandId: string, @Body() body: { password: string; username: string },
    @CurrentUser() actor: AuthUser, @Req() req: any) {
    const passwordHash = await hashPassword(body.password);
    return this.prisma.$transaction(async tx => {
      const brand = await tx.brand.findUnique({ where: { id: brandId },
        select: { isSelfOperated: true, users: brandOwner } });
      if (!brand || brand.isSelfOperated) throw new BadRequestException('请选择外部品牌');
      const owner = brand.users[0];
      if (!owner || owner.username !== body.username) throw new BadRequestException('品牌账号不匹配，请刷新后重试');
      await tx.user.update({ where: { id: owner.id }, data: { passwordHash, failedLogins: 0, lockedUntil: null } });
      await tx.refreshToken.updateMany({ where: { userId: owner.id, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.auditLog.create({ data: { userId: actor.id, brandId, action: 'RESET_BRAND_PASSWORD',
        entity: 'User', entityId: owner.id, ip: extractClientIp(req) } });
      return { ok: true };
    });
  }

  private validateTerms(body: any) {
    for (const value of [body.quotaCodes]) {
      if (value !== undefined && (!Number.isInteger(value) || value < 1 || value > 2147483647))
        throw new BadRequestException('配额必须为正整数');
    }
    if (body.expiresAt && !Number.isFinite(Date.parse(body.expiresAt))) throw new BadRequestException('有效期无效');
    if (body.name !== undefined && (typeof body.name !== 'string' || !body.name.trim())) throw new BadRequestException('请填写品牌名称');
    if (body.status !== undefined && !Object.values(BrandStatus).includes(body.status))
      throw new BadRequestException('品牌状态无效');
  }

  @Post('brands')
  async createBrand(@Body() body: any, @CurrentUser() user: AuthUser, @Req() req: any) {
    this.validateTerms(body);
    const slug = String(body.slug || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
    const codePrefix = String(body.codePrefix || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!body.name || slug.length < 2 || codePrefix.length < 2) {
      throw new BadRequestException('请填写品牌名称、标识（≥2位）与码前缀（≥2位）');
    }

    const plan = body.planId
      ? await this.prisma.platformPlan.findUnique({ where: { id: body.planId } })
      : await this.prisma.platformPlan.findFirst({ where: { isDefault: true } });

    const username = String(body.adminUsername || '').trim();
    if (!username || /\s/.test(username)) throw new BadRequestException('请填写无空格的管理员账号');
    const passwordHash = await hashPassword(body.adminPassword);
    const brand = await this.prisma.brand.create({
      data: {
        slug,
        users: { create: { username, passwordHash, role: UserRole.BRAND_ADMIN, displayName: body.name.trim() + '管理员' } },
        name: String(body.name).trim(),
        englishName: body.englishName?.trim() || null,
        codePrefix,
        theme: body.theme || 'atelier',
        description: body.description?.trim() || null,
        servicePhone: body.servicePhone?.trim() || null,
        planId: plan?.id || null,
        quotaCodes: Number(body.quotaCodes) || plan?.maxCodes || 100000,
        expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
      },
    }).catch(accountError);

    const initialAdmin = { username };

    await this.audit.log({
      userId: user.id,
      action: 'PLATFORM_CREATE_BRAND',
      entity: 'Brand',
      entityId: brand.id,
      detail: { slug, codePrefix },
      ip: extractClientIp(req),
    });

    return { brand, initialAdmin };
  }

  @Patch('brands/:id')
  async updateBrand(@Param('id') id: string, @Body() body: any, @CurrentUser() user: AuthUser, @Req() req: any) {
    this.validateTerms(body);
    const existing = await this.prisma.brand.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('品牌不存在');

    const data: any = {};
    if (existing.isSelfOperated) {
      if (user.role !== UserRole.PLATFORM_ADMIN) throw new ForbiddenException('仅超级管理员可维护自营品牌');
      if (body.unlimitedCodes !== undefined) {
        if (typeof body.unlimitedCodes !== 'boolean') throw new BadRequestException('配额开关无效');
        data.unlimitedCodes = body.unlimitedCodes;
      }
      if (body.codePrefix !== undefined && body.codePrefix !== existing.codePrefix ||
          body.slug !== undefined && body.slug !== existing.slug) {
        if (await this.prisma.traceCode.count({ where: { brandId: id } }))
          throw new BadRequestException('已有溯源码，不能再更改品牌标识和码前缀');
        const slug = String(body.slug ?? existing.slug).trim().toLowerCase();
        const codePrefix = String(body.codePrefix ?? existing.codePrefix).trim().toUpperCase();
        if (!/^[a-z0-9-]{2,48}$/.test(slug) || !/^[A-Z0-9]{2,8}$/.test(codePrefix))
          throw new BadRequestException('请检查品牌标识及码前缀（2 至 8 位字母或数字）');
        Object.assign(data, { slug, codePrefix });
      }
    } else if (body.unlimitedCodes !== undefined) {
      throw new BadRequestException('仅自营品牌可以不限年度赋码量');
    }
    if (body.name !== undefined) data.name = String(body.name).trim();
    if (body.englishName !== undefined) data.englishName = body.englishName ? String(body.englishName).trim() : null;
    if (body.status !== undefined) data.status = body.status;
    if (body.planId !== undefined) data.planId = body.planId || null;
    if (body.quotaCodes !== undefined) data.quotaCodes = Number(body.quotaCodes);
    if (body.expiresAt !== undefined) data.expiresAt = body.expiresAt ? new Date(body.expiresAt) : null;
    if (body.theme !== undefined) data.theme = body.theme;

    const updated = await this.prisma.brand.update({ where: { id }, data }).catch(accountError);
    await this.audit.log({
      userId: user.id,
      action: 'PLATFORM_UPDATE_BRAND',
      entity: 'Brand',
      entityId: id,
      detail: data,
      ip: extractClientIp(req),
    });
    return updated;
  }

  @Get('applications')
  listApplications(@Query('status') status?: ApplicationStatus) {
    return this.prisma.brandApplication.findMany({
      where: status ? { status } : undefined,
      orderBy: { createdAt: 'desc' },
    });
  }

  @Post('applications/:id/review')
  async reviewApplication(
    @Param('id') id: string,
    @Body() body: { approve: boolean; reviewNote?: string; adminUsername?: string; adminPassword?: string; planId?: string },
    @CurrentUser() user: AuthUser,
    @Req() req: any,
  ) {
    const app = await this.prisma.brandApplication.findUnique({ where: { id } });
    if (!app) throw new NotFoundException('入驻申请不存在');
    if (app.status !== ApplicationStatus.PENDING) {
      throw new BadRequestException('该申请已被审核处理');
    }

    if (!body.approve) {
      const rejected = await this.prisma.brandApplication.update({
        where: { id, status: ApplicationStatus.PENDING },
        data: {
          status: ApplicationStatus.REJECTED,
          reviewNote: body.reviewNote || '资质未通过审核',
          reviewedById: user.id,
          reviewedAt: new Date(),
        },
      });
      await this.audit.log({
        userId: user.id,
        action: 'PLATFORM_REJECT_APPLICATION',
        entity: 'BrandApplication',
        entityId: id,
        ip: extractClientIp(req),
      });
      return { application: rejected };
    }

    const plan = body.planId
      ? await this.prisma.platformPlan.findUnique({ where: { id: body.planId } })
      : await this.prisma.platformPlan.findFirst({ where: { isDefault: true } });

    const adminUsername = String(body.adminUsername || (app.desiredSlug + '_admin')).trim();
    if (!adminUsername || /\s/.test(adminUsername)) throw new BadRequestException('管理员账号无效');
    const passwordHash = await hashPassword(body.adminPassword ?? '');
    const { brand, approved } = await this.prisma.$transaction(async tx => {
      const brand = await tx.brand.create({
        data: {
          slug: app.desiredSlug,
          name: app.brandName,
          englishName: app.englishName,
          codePrefix: app.desiredPrefix,
          description: app.intro,
          servicePhone: app.contactPhone,
          planId: plan?.id || null,
          quotaCodes: plan?.maxCodes || 100000,
        },
      });

      await tx.user.create({
        data: {
          username: adminUsername,
          passwordHash,
          displayName: `${brand.name}管理员`,
          phone: app.contactPhone,
          email: app.contactEmail,
          role: UserRole.BRAND_ADMIN,
          brandId: brand.id,
        },
      });

      const approved = await tx.brandApplication.update({
        where: { id, status: ApplicationStatus.PENDING },
        data: {
          status: ApplicationStatus.APPROVED,
          reviewNote: body.reviewNote || '审核通过，已自动开通品牌空间',
          reviewedById: user.id,
          reviewedAt: new Date(),
          createdBrandId: brand.id,
        },
      });

      return { brand, approved };
    }).catch(accountError);

    await this.audit.log({
      userId: user.id,
      action: 'PLATFORM_APPROVE_APPLICATION',
      entity: 'BrandApplication',
      entityId: id,
      detail: { brandId: brand.id, adminUsername },
      ip: extractClientIp(req),
    });

    return {
      application: approved,
      brand,
      initialAdmin: { username: adminUsername },
    };
  }

  @Get('plans')
  listPlans() {
    return this.prisma.platformPlan.findMany({
      orderBy: { pricePerYear: 'asc' },
      include: { _count: { select: { brands: true } } },
    });
  }

  @Post('plans')
  createPlan(@Body() body: any) {
    return this.prisma.platformPlan.create({
      data: {
        code: String(body.code).trim().toLowerCase(),
        name: String(body.name).trim(),
        description: body.description || null,
        maxCodes: Number(body.maxCodes) || 100000,
        maxStorageMb: Number(body.maxStorageMb) || 1024,
        pricePerYear: Number(body.pricePerYear) || 0,
        isDefault: !!body.isDefault,
      },
    });
  }

  @Patch('plans/:id')
  updatePlan(@Param('id') id: string, @Body() body: any) {
    return this.prisma.platformPlan.update({
      where: { id },
      data: {
        name: body.name,
        description: body.description,
        maxCodes: body.maxCodes != null ? Number(body.maxCodes) : undefined,
        maxStorageMb: body.maxStorageMb != null ? Number(body.maxStorageMb) : undefined,
        pricePerYear: body.pricePerYear != null ? Number(body.pricePerYear) : undefined,
      },
    });
  }

  @Get('settings')
  async getSettings() {
    const s = await this.prisma.platformSetting.findUnique({ where: { id: 'default' } });
    return (
      s || {
        id: 'default',
        platformName: '衣迹服装溯源平台',
        englishName: 'YIJITRACE PLATFORM',
        logoUrl: null,
        agreement: '',
        announcement: '',
      }
    );
  }

  @Patch('settings')
  async updateSettings(@Body() body: any, @CurrentUser() user: AuthUser, @Req() req: any) {
    const updated = await this.prisma.platformSetting.upsert({
      where: { id: 'default' },
      update: {
        platformName: body.platformName,
        englishName: body.englishName,
        logoUrl: body.logoUrl,
        agreement: body.agreement,
        announcement: body.announcement,
      },
      create: {
        id: 'default',
        platformName: body.platformName || '衣迹服装溯源平台',
        englishName: body.englishName || 'YIJITRACE PLATFORM',
        logoUrl: body.logoUrl || null,
        agreement: body.agreement || '',
        announcement: body.announcement || null,
      },
    });
    await this.audit.log({
      userId: user.id,
      action: 'PLATFORM_UPDATE_SETTINGS',
      entity: 'PlatformSetting',
      entityId: 'default',
      ip: extractClientIp(req),
    });
    return updated;
  }

  @Get('audit')
  listAudit(@Query('limit') limit?: string) {
    return this.prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: Math.min(200, Number(limit) || 50),
      include: {
        user: { select: { username: true, displayName: true } },
        brand: { select: { name: true } },
      },
    });
  }
}
