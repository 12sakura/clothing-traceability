import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AppealStatus, CodeStatus, LogisticsType, UserRole } from '@prisma/client';
import { Response } from 'express';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { normalizeCode } from '@trace/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.service';
import { BrandScopeGuard, JwtAuthGuard, RolesGuard } from '../../common/auth/auth.guards';
import { AuthUser, CurrentUser, extractClientIp, Roles } from '../../common/auth/auth.decorators';

@ApiTags('Admin Operations')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, BrandScopeGuard, RolesGuard)
@Controller()
export class OperationsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ==================== LOGISTICS (/ops & /admin) ====================
  @Get('admin/logistics')
  async listLogistics(@CurrentUser() user: AuthUser, @Query('q') q?: string, @Query('type') type?: LogisticsType) {
    const where: any = { brandId: user.brandId! };
    if (user.role === UserRole.DEALER_USER && user.dealerId) {
      where.dealerId = user.dealerId;
    }
    if (q) where.code = { contains: normalizeCode(q), mode: 'insensitive' };
    if (type) where.type = type;

    return this.prisma.logisticsEvent.findMany({
      where,
      orderBy: { at: 'desc' },
      take: 100,
      include: {
        dealer: { select: { id: true, name: true } },
        traceCode: { select: { product: { select: { name: true } }, kind: true } },
      },
    });
  }

  @Post('ops/logistics')
  @Roles(UserRole.BRAND_ADMIN, UserRole.BRAND_WAREHOUSE, UserRole.BRAND_QA, UserRole.DEALER_USER)
  async recordLogistics(
    @Body()
    body: {
      codes: string[];
      type: LogisticsType;
      fromLocation?: string;
      toLocation?: string;
      dealerId?: string;
      note?: string;
      autoActivate?: boolean;
    },
    @CurrentUser() user: AuthUser,
    @Req() req: any,
  ) {
    const rawList = Array.isArray(body.codes) ? body.codes : [];
    const normalized = Array.from(new Set(rawList.map(normalizeCode).filter(Boolean)));
    if (!normalized.length) throw new BadRequestException('请至少扫描一个溯源码');

    const dealerId = user.role === UserRole.DEALER_USER ? user.dealerId : body.dealerId || null;
    const dealer = dealerId
      ? await this.prisma.dealer.findFirst({ where: { id: dealerId, brandId: user.brandId! } })
      : null;

    const foundCodes = await this.prisma.traceCode.findMany({
      where: { brandId: user.brandId!, code: { in: normalized } },
    });

    // Expand carton codes to their child items automatically
    const cartonCodes = foundCodes.filter((c) => c.kind === 'CARTON').map((c) => c.code);
    const childItems = cartonCodes.length
      ? await this.prisma.traceCode.findMany({
          where: { brandId: user.brandId!, parentCode: { in: cartonCodes } },
        })
      : [];

    const allTargets = [...foundCodes, ...childItems];
    const uniqueMap = new Map(allTargets.map((c) => [c.id, c]));
    const targets = Array.from(uniqueMap.values());
    if (!targets.length) throw new NotFoundException('未找到属于本品牌的溯源码');

    await this.prisma.logisticsEvent.createMany({
      data: targets.map((c) => ({
        brandId: user.brandId!,
        codeId: c.id,
        code: c.code,
        type: body.type,
        fromLocation: body.fromLocation?.trim() || null,
        toLocation: body.toLocation?.trim() || dealer?.name || null,
        dealerId: dealer?.id || null,
        operatorId: user.id,
        operatorName: user.displayName,
        note: body.note?.trim() || null,
      })),
    });

    // Update dealer ownership & optionally activate on outbound/inbound
    const targetIds = targets.map((t) => t.id);
    if (dealer) {
      await this.prisma.traceCode.updateMany({
        where: { id: { in: targetIds } },
        data: { dealerId: dealer.id },
      });
    }
    if (body.autoActivate !== false && (body.type === LogisticsType.OUTBOUND || body.type === LogisticsType.INBOUND)) {
      await this.prisma.traceCode.updateMany({
        where: { id: { in: targetIds }, status: CodeStatus.UNACTIVATED },
        data: { status: CodeStatus.ACTIVE, activatedAt: new Date() },
      });
    }
    if (body.type === LogisticsType.RETURN) {
      await this.prisma.traceCode.updateMany({
        where: { id: { in: targetIds } },
        data: { dealerId: null },
      });
    }

    await this.audit.log({
      brandId: user.brandId,
      userId: user.id,
      action: `LOGISTICS_${body.type}`,
      entity: 'LogisticsEvent',
      detail: { count: targets.length, dealerId: dealer?.id },
      ip: extractClientIp(req),
    });

    return {
      processedCount: targets.length,
      expandedFromCartons: childItems.length,
      notFound: normalized.filter((c) => !foundCodes.some((f) => f.code === c)),
    };
  }

  // ==================== SCANS ====================
  @Get('admin/scans')
  async listScans(
    @CurrentUser() user: AuthUser,
    @Query('q') q?: string,
    @Query('flag') flag?: string,
    @Query('page') page = '1',
    @Query('pageSize') pageSize = '15',
  ) {
    const p = Math.max(1, Number(page) || 1);
    const size = Math.min(100, Math.max(1, Number(pageSize) || 15));
    const where: any = { brandId: user.brandId! };
    if (q) where.code = { contains: normalizeCode(q), mode: 'insensitive' };
    if (flag === 'cross') where.isCrossRegion = true;

    const [total, items] = await Promise.all([
      this.prisma.scanLog.count({ where }),
      this.prisma.scanLog.findMany({
        where,
        orderBy: { at: 'desc' },
        skip: (p - 1) * size,
        take: size,
        include: {
          traceCode: { select: { product: { select: { name: true } }, batch: { select: { code: true } } } },
        },
      }),
    ]);

    return { total, page: p, pageSize: size, items };
  }

  @Get('admin/scans/export')
  async exportScans(@CurrentUser() user: AuthUser, @Res() res: Response) {
    const items = await this.prisma.scanLog.findMany({
      where: { brandId: user.brandId! },
      orderBy: { at: 'desc' },
      take: 5000,
      include: { traceCode: { select: { product: { select: { name: true } } } } },
    });
    const lines = ['\uFEFFtime,code,product,province,city,source,result,isCrossRegion,ip'];
    for (const s of items) {
      lines.push(
        `${s.at.toISOString()},${s.code},"${s.traceCode?.product?.name || ''}",${s.province || ''},${s.city || ''},${s.source},${s.result},${s.isCrossRegion},${s.ip || ''}`,
      );
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="scan-logs.csv"');
    res.send(lines.join('\n'));
  }

  // ==================== APPEALS ====================
  @Get('admin/appeals')
  listAppeals(@CurrentUser() user: AuthUser, @Query('status') status?: AppealStatus) {
    const where: any = { brandId: user.brandId! };
    if (status) where.status = status;
    return this.prisma.appeal.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: { assignee: { select: { id: true, displayName: true } } },
    });
  }

  @Patch('admin/appeals/:id')
  @Roles(UserRole.BRAND_ADMIN, UserRole.BRAND_SUPPORT, UserRole.BRAND_QA)
  async resolveAppeal(
    @Param('id') id: string,
    @Body() body: { status: AppealStatus; reply?: string; assigneeId?: string },
    @CurrentUser() user: AuthUser,
    @Req() req: any,
  ) {
    const existing = await this.prisma.appeal.findFirst({ where: { id, brandId: user.brandId! } });
    if (!existing) throw new NotFoundException('申诉记录不存在');
    if (body.status === AppealStatus.RESOLVED && !body.reply?.trim()) {
      throw new BadRequestException('标记为已处理时请填写回复内容');
    }

    const updated = await this.prisma.appeal.update({
      where: { id },
      data: {
        status: body.status,
        reply: body.reply !== undefined ? body.reply.trim() : existing.reply,
        assigneeId: body.assigneeId || user.id,
        resolvedAt: body.status === AppealStatus.RESOLVED ? new Date() : existing.resolvedAt,
      },
    });
    await this.audit.log({
      brandId: user.brandId,
      userId: user.id,
      action: 'RESOLVE_APPEAL',
      entity: 'Appeal',
      entityId: id,
      detail: { status: body.status },
      ip: extractClientIp(req),
    });
    return updated;
  }

  // ==================== USERS & API KEYS ====================
  @Get('admin/users')
  @Roles(UserRole.BRAND_ADMIN)
  listUsers(@CurrentUser() user: AuthUser) {
    return this.prisma.user.findMany({
      where: { brandId: user.brandId! },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        username: true,
        displayName: true,
        email: true,
        phone: true,
        role: true,
        dealerId: true,
        dealer: { select: { name: true } },
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
      },
    });
  }

  @Post('admin/users')
  @Roles(UserRole.BRAND_ADMIN)
  async createUser(@Body() body: any, @CurrentUser() user: AuthUser) {
    const allowed: UserRole[] = [
      UserRole.BRAND_ADMIN,
      UserRole.BRAND_QA,
      UserRole.BRAND_WAREHOUSE,
      UserRole.BRAND_SUPPORT,
      UserRole.BRAND_VIEWER,
      UserRole.DEALER_USER,
    ];
    if (!allowed.includes(body.role)) throw new BadRequestException('不支持的角色类型');
    const [brand, count] = await Promise.all([
      this.prisma.brand.findUnique({ where: { id: user.brandId! } }),
      this.prisma.user.count({ where: { brandId: user.brandId! } }),
    ]);
    if (brand && count >= brand.quotaUsers) {
      throw new BadRequestException(`已达到品牌账号上限（${brand.quotaUsers} 个）`);
    }
    return this.prisma.user.create({
      data: {
        username: String(body.username).trim(),
        passwordHash: await bcrypt.hash(String(body.password || 'Brand@2024'), 10),
        displayName: String(body.displayName || body.username).trim(),
        email: body.email?.trim() || null,
        phone: body.phone?.trim() || null,
        role: body.role,
        brandId: user.brandId!,
        dealerId: body.role === UserRole.DEALER_USER ? body.dealerId || null : null,
      },
      select: { id: true, username: true, displayName: true, role: true, isActive: true },
    });
  }

  @Patch('admin/users/:id')
  @Roles(UserRole.BRAND_ADMIN)
  async updateUser(@Param('id') id: string, @Body() body: any, @CurrentUser() user: AuthUser) {
    const existing = await this.prisma.user.findFirst({ where: { id, brandId: user.brandId! } });
    if (!existing) throw new NotFoundException('用户不存在');
    const data: any = {};
    if (body.displayName !== undefined) data.displayName = String(body.displayName).trim();
    if (body.isActive !== undefined) data.isActive = !!body.isActive;
    if (body.role !== undefined) data.role = body.role;
    if (body.password) data.passwordHash = await bcrypt.hash(String(body.password), 10);
    return this.prisma.user.update({
      where: { id },
      data,
      select: { id: true, username: true, displayName: true, role: true, isActive: true },
    });
  }

  @Get('admin/api-keys')
  @Roles(UserRole.BRAND_ADMIN)
  listApiKeys(@CurrentUser() user: AuthUser) {
    return this.prisma.apiKey.findMany({
      where: { brandId: user.brandId! },
      orderBy: { createdAt: 'desc' },
      select: { id: true, name: true, keyPrefix: true, isActive: true, lastUsedAt: true, createdAt: true },
    });
  }

  @Post('admin/api-keys')
  @Roles(UserRole.BRAND_ADMIN)
  async createApiKey(@Body() body: { name: string }, @CurrentUser() user: AuthUser) {
    const rawKey = `tk_${crypto.randomBytes(24).toString('hex')}`;
    const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
    const rec = await this.prisma.apiKey.create({
      data: {
        brandId: user.brandId!,
        name: String(body.name || 'ERP 对接密钥').trim(),
        keyPrefix: rawKey.slice(0, 10),
        keyHash,
      },
      select: { id: true, name: true, keyPrefix: true, isActive: true, createdAt: true },
    });
    return { ...rec, plainKey: rawKey };
  }

  @Delete('admin/api-keys/:id')
  @Roles(UserRole.BRAND_ADMIN)
  async deleteApiKey(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    await this.prisma.apiKey.deleteMany({ where: { id, brandId: user.brandId! } });
    return { ok: true };
  }

  // ==================== SETTINGS & AUDIT & EXPORT ====================
  @Get('admin/settings')
  async getSettings(@CurrentUser() user: AuthUser) {
    const [brand, counts] = await Promise.all([
      this.prisma.brand.findUnique({
        where: { id: user.brandId! },
        include: { plan: { select: { name: true } } },
      }),
      Promise.all([
        this.prisma.product.count({ where: { brandId: user.brandId! } }),
        this.prisma.batch.count({ where: { brandId: user.brandId! } }),
        this.prisma.traceCode.count({ where: { brandId: user.brandId! } }),
        this.prisma.scanLog.count({ where: { brandId: user.brandId! } }),
        this.prisma.appeal.count({ where: { brandId: user.brandId! } }),
      ]),
    ]);
    return {
      brand,
      counts: {
        products: counts[0],
        batches: counts[1],
        codes: counts[2],
        scans: counts[3],
        appeals: counts[4],
      },
    };
  }

  @Patch('admin/settings')
  @Roles(UserRole.BRAND_ADMIN)
  async updateSettings(@Body() body: any, @CurrentUser() user: AuthUser, @Req() req: any) {
    const data: any = {};
    if (body.name !== undefined) data.name = String(body.name).trim();
    if (body.englishName !== undefined) data.englishName = body.englishName ? String(body.englishName).trim() : null;
    if (body.logoUrl !== undefined) data.logoUrl = body.logoUrl || null;
    if (body.description !== undefined) data.description = body.description || null;
    if (body.servicePhone !== undefined) data.servicePhone = body.servicePhone || null;
    if (body.website !== undefined) data.website = body.website || null;
    if (body.theme !== undefined) data.theme = body.theme;
    if (body.riskConfig !== undefined) data.riskConfig = body.riskConfig;

    const updated = await this.prisma.brand.update({ where: { id: user.brandId! }, data });
    await this.audit.log({
      brandId: user.brandId,
      userId: user.id,
      action: 'UPDATE_BRAND_SETTINGS',
      entity: 'Brand',
      entityId: user.brandId,
      detail: { fields: Object.keys(data) },
      ip: extractClientIp(req),
    });
    return updated;
  }

  @Get('admin/audit')
  @Roles(UserRole.BRAND_ADMIN)
  listBrandAudit(@CurrentUser() user: AuthUser) {
    return this.prisma.auditLog.findMany({
      where: { brandId: user.brandId! },
      orderBy: { createdAt: 'desc' },
      take: 80,
      include: { user: { select: { username: true, displayName: true } } },
    });
  }

  @Get('admin/export')
  @Roles(UserRole.BRAND_ADMIN)
  async exportBrandJson(@CurrentUser() user: AuthUser, @Res() res: Response) {
    const brandId = user.brandId!;
    const [brand, products, batches, dealers, reports, codes, scans, appeals] = await Promise.all([
      this.prisma.brand.findUnique({ where: { id: brandId } }),
      this.prisma.product.findMany({ where: { brandId } }),
      this.prisma.batch.findMany({ where: { brandId }, include: { processes: true } }),
      this.prisma.dealer.findMany({ where: { brandId } }),
      this.prisma.report.findMany({ where: { brandId } }),
      this.prisma.traceCode.findMany({ where: { brandId }, take: 5000 }),
      this.prisma.scanLog.findMany({ where: { brandId }, take: 5000 }),
      this.prisma.appeal.findMany({ where: { brandId } }),
    ]);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="brand-${brand?.slug || 'export'}.json"`);
    res.send(JSON.stringify({ exportedAt: new Date().toISOString(), brand, products, batches, dealers, reports, codes, scans, appeals }, null, 2));
  }
}
