import {
  BadRequestException,
  Body,
  Controller,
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
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.service';
import { JwtAuthGuard, PLATFORM_ROLES, RolesGuard } from '../../common/auth/auth.guards';
import { AuthUser, CurrentUser, extractClientIp, Roles } from '../../common/auth/auth.decorators';

@ApiTags('Platform')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(...PLATFORM_ROLES)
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
        this.prisma.brand.count({ where: { status: BrandStatus.ACTIVE } }),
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
            _count: { select: { products: true, codes: true, scans: true, users: true } },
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
    return this.prisma.brand.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        plan: { select: { id: true, name: true, code: true } },
        _count: { select: { products: true, batches: true, codes: true, scans: true, users: true } },
      },
    });
  }

  @Post('brands')
  async createBrand(@Body() body: any, @CurrentUser() user: AuthUser, @Req() req: any) {
    const slug = String(body.slug || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
    const codePrefix = String(body.codePrefix || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!body.name || slug.length < 2 || codePrefix.length < 2) {
      throw new BadRequestException('请填写品牌名称、标识（≥2位）与码前缀（≥2位）');
    }

    const plan = body.planId
      ? await this.prisma.platformPlan.findUnique({ where: { id: body.planId } })
      : await this.prisma.platformPlan.findFirst({ where: { isDefault: true } });

    const brand = await this.prisma.brand.create({
      data: {
        slug,
        name: String(body.name).trim(),
        englishName: body.englishName?.trim() || null,
        codePrefix,
        theme: body.theme || 'atelier',
        description: body.description?.trim() || null,
        servicePhone: body.servicePhone?.trim() || null,
        planId: plan?.id || null,
        quotaCodes: Number(body.quotaCodes) || plan?.maxCodes || 100000,
        quotaUsers: Number(body.quotaUsers) || plan?.maxUsers || 10,
        expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
      },
    });

    let initialAdmin: { username: string; password: string } | null = null;
    if (body.adminUsername) {
      const adminUsername = String(body.adminUsername).trim();
      const adminPass = String(body.adminPassword || 'Brand@2024');
      await this.prisma.user.create({
        data: {
          username: adminUsername,
          passwordHash: await bcrypt.hash(adminPass, 10),
          displayName: `${brand.name}管理员`,
          role: UserRole.BRAND_ADMIN,
          brandId: brand.id,
        },
      });
      initialAdmin = { username: adminUsername, password: adminPass };
    }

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
    const existing = await this.prisma.brand.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('品牌不存在');

    const data: any = {};
    if (body.name !== undefined) data.name = String(body.name).trim();
    if (body.englishName !== undefined) data.englishName = body.englishName ? String(body.englishName).trim() : null;
    if (body.status !== undefined) data.status = body.status;
    if (body.planId !== undefined) data.planId = body.planId || null;
    if (body.quotaCodes !== undefined) data.quotaCodes = Number(body.quotaCodes);
    if (body.quotaUsers !== undefined) data.quotaUsers = Number(body.quotaUsers);
    if (body.expiresAt !== undefined) data.expiresAt = body.expiresAt ? new Date(body.expiresAt) : null;
    if (body.theme !== undefined) data.theme = body.theme;

    const updated = await this.prisma.brand.update({ where: { id }, data });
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
        where: { id },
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

    const brand = await this.prisma.brand.create({
      data: {
        slug: app.desiredSlug,
        name: app.brandName,
        englishName: app.englishName,
        codePrefix: app.desiredPrefix,
        description: app.intro,
        servicePhone: app.contactPhone,
        planId: plan?.id || null,
        quotaCodes: plan?.maxCodes || 100000,
        quotaUsers: plan?.maxUsers || 10,
      },
    });

    const adminUsername = (body.adminUsername || `${app.desiredSlug}_admin`).trim();
    const adminPassword = (body.adminPassword || 'Brand@2024').trim();
    await this.prisma.user.create({
      data: {
        username: adminUsername,
        passwordHash: await bcrypt.hash(adminPassword, 10),
        displayName: `${brand.name}管理员`,
        phone: app.contactPhone,
        email: app.contactEmail,
        role: UserRole.BRAND_ADMIN,
        brandId: brand.id,
      },
    });

    const approved = await this.prisma.brandApplication.update({
      where: { id },
      data: {
        status: ApplicationStatus.APPROVED,
        reviewNote: body.reviewNote || '审核通过，已自动开通品牌空间',
        reviewedById: user.id,
        reviewedAt: new Date(),
        createdBrandId: brand.id,
      },
    });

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
      initialAdmin: { username: adminUsername, password: adminPassword },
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
        maxUsers: Number(body.maxUsers) || 10,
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
        maxUsers: body.maxUsers != null ? Number(body.maxUsers) : undefined,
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
