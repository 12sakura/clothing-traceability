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
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.service';
import { BRAND_WRITE_ROLES, STAFF_ROLES, BrandScopeGuard, JwtAuthGuard, RolesGuard } from '../../common/auth/auth.guards';
import { AuthUser, CurrentUser, extractClientIp, Roles } from '../../common/auth/auth.decorators';

@ApiTags('Admin Catalog')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, BrandScopeGuard, RolesGuard)
@Roles(...STAFF_ROLES)
@Controller('admin')
export class CatalogController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ==================== PRODUCTS ====================
  @Get('products')
  async listProducts(@CurrentUser() user: AuthUser) {
    const items = await this.prisma.product.findMany({
      where: { brandId: user.brandId! },
      orderBy: { createdAt: 'desc' },
      include: {
        skus: true,
        _count: { select: { batches: true, codes: true } },
      },
    });
    return items;
  }

  @Post('products')
  @Roles(...BRAND_WRITE_ROLES)
  async createProduct(@Body() body: any, @CurrentUser() user: AuthUser, @Req() req: any) {
    if (!body.name || !body.styleNo || !body.category || !body.fabric) {
      throw new BadRequestException('请填写产品名称、款号、品类与面料成分');
    }
    const created = await this.prisma.product.create({
      data: {
        brandId: user.brandId!,
        name: String(body.name).trim(),
        styleNo: String(body.styleNo).trim(),
        category: String(body.category).trim(),
        fabric: String(body.fabric).trim(),
        lining: body.lining?.trim() || null,
        execStandard: body.execStandard?.trim() || null,
        safety: body.safety?.trim() || null,
        colors: body.colors?.trim() || null,
        sizes: body.sizes?.trim() || null,
        care: body.care?.trim() || null,
        image: body.image?.trim() || null,
      },
    });
    await this.audit.log({
      brandId: user.brandId,
      userId: user.id,
      action: 'CREATE_PRODUCT',
      entity: 'Product',
      entityId: created.id,
      ip: extractClientIp(req),
    });
    return created;
  }

  @Patch('products/:id')
  @Roles(...BRAND_WRITE_ROLES)
  async updateProduct(@Param('id') id: string, @Body() body: any, @CurrentUser() user: AuthUser, @Req() req: any) {
    const existing = await this.prisma.product.findFirst({ where: { id, brandId: user.brandId! } });
    if (!existing) throw new NotFoundException('产品不存在');
    const updated = await this.prisma.product.update({
      where: { id },
      data: {
        name: body.name !== undefined ? String(body.name).trim() : undefined,
        styleNo: body.styleNo !== undefined ? String(body.styleNo).trim() : undefined,
        category: body.category !== undefined ? String(body.category).trim() : undefined,
        fabric: body.fabric !== undefined ? String(body.fabric).trim() : undefined,
        lining: body.lining !== undefined ? body.lining : undefined,
        execStandard: body.execStandard !== undefined ? body.execStandard : undefined,
        safety: body.safety !== undefined ? body.safety : undefined,
        colors: body.colors !== undefined ? body.colors : undefined,
        sizes: body.sizes !== undefined ? body.sizes : undefined,
        care: body.care !== undefined ? body.care : undefined,
        image: body.image !== undefined ? body.image : undefined,
        isArchived: body.isArchived !== undefined ? !!body.isArchived : undefined,
      },
    });
    await this.audit.log({
      brandId: user.brandId,
      userId: user.id,
      action: 'UPDATE_PRODUCT',
      entity: 'Product',
      entityId: id,
      ip: extractClientIp(req),
    });
    return updated;
  }

  @Delete('products/:id')
  @Roles(UserRole.BRAND_ADMIN)
  async deleteProduct(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    const existing = await this.prisma.product.findFirst({ where: { id, brandId: user.brandId! } });
    if (!existing) throw new NotFoundException('产品不存在');
    await this.prisma.product.delete({ where: { id } });
    return { ok: true };
  }

  // ==================== FACTORIES ====================
  @Get('factories')
  listFactories(@CurrentUser() user: AuthUser) {
    return this.prisma.factory.findMany({
      where: { brandId: user.brandId! },
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { batches: true } } },
    });
  }

  @Post('factories')
  @Roles(...BRAND_WRITE_ROLES)
  createFactory(@Body() body: any, @CurrentUser() user: AuthUser) {
    if (!body.code || !body.name) throw new BadRequestException('请填写工厂编号与名称');
    return this.prisma.factory.create({
      data: {
        brandId: user.brandId!,
        code: String(body.code).trim(),
        name: String(body.name).trim(),
        location: body.location?.trim() || null,
        contact: body.contact?.trim() || null,
      },
    });
  }

  @Patch('factories/:id')
  @Roles(...BRAND_WRITE_ROLES)
  async updateFactory(@Param('id') id: string, @Body() body: any, @CurrentUser() user: AuthUser) {
    const existing = await this.prisma.factory.findFirst({ where: { id, brandId: user.brandId! } });
    if (!existing) throw new NotFoundException('工厂不存在');
    return this.prisma.factory.update({
      where: { id },
      data: {
        code: body.code,
        name: body.name,
        location: body.location,
        contact: body.contact,
      },
    });
  }

  // ==================== BATCHES & PROCESSES ====================
  @Get('batches')
  listBatches(@CurrentUser() user: AuthUser) {
    return this.prisma.batch.findMany({
      where: { brandId: user.brandId! },
      orderBy: { createdAt: 'desc' },
      include: {
        product: { select: { id: true, name: true, styleNo: true } },
        processes: { orderBy: [{ at: 'asc' }, { sortOrder: 'asc' }] },
        _count: { select: { codes: true, reports: true } },
      },
    });
  }

  @Post('batches')
  @Roles(...BRAND_WRITE_ROLES)
  async createBatch(@Body() body: any, @CurrentUser() user: AuthUser, @Req() req: any) {
    if (!body.code || !body.productId || !body.factory) {
      throw new BadRequestException('请填写批次号、关联产品与生产工厂');
    }
    const product = await this.prisma.product.findFirst({
      where: { id: body.productId, brandId: user.brandId! },
    });
    if (!product) throw new BadRequestException('关联产品不存在');

    if (body.factoryId && !await this.prisma.factory.findFirst({ where: { id: body.factoryId, brandId: user.brandId! } }))
      throw new BadRequestException('工厂不属于当前品牌');
    const regions = this.parseRegions(body.authorizedRegions);
    const created = await this.prisma.batch.create({
      data: {
        brandId: user.brandId!,
        code: String(body.code).trim().toUpperCase(),
        productId: body.productId,
        factoryId: body.factoryId || null,
        factory: String(body.factory).trim(),
        factoryCode: body.factoryCode?.trim() || null,
        producedAt: body.producedAt ? new Date(body.producedAt) : null,
        quantity: body.quantity ? Number(body.quantity) : null,
        authorizedRegions: regions,
        note: body.note?.trim() || null,
      },
      include: { product: { select: { id: true, name: true, styleNo: true } }, processes: true },
    });
    await this.audit.log({
      brandId: user.brandId,
      userId: user.id,
      action: 'CREATE_BATCH',
      entity: 'Batch',
      entityId: created.id,
      ip: extractClientIp(req),
    });
    return created;
  }

  @Patch('batches/:id')
  @Roles(...BRAND_WRITE_ROLES)
  async updateBatch(@Param('id') id: string, @Body() body: any, @CurrentUser() user: AuthUser) {
    const existing = await this.prisma.batch.findFirst({ where: { id, brandId: user.brandId! } });
    if (!existing) throw new NotFoundException('批次不存在');
    if (body.productId !== undefined && !await this.prisma.product.findFirst({ where: { id: body.productId, brandId: user.brandId! } }))
      throw new BadRequestException('产品不属于当前品牌');
    return this.prisma.batch.update({
      where: { id },
      data: {
        code: body.code !== undefined ? String(body.code).trim().toUpperCase() : undefined,
        productId: body.productId !== undefined ? body.productId : undefined,
        factory: body.factory !== undefined ? String(body.factory).trim() : undefined,
        factoryCode: body.factoryCode !== undefined ? body.factoryCode : undefined,
        producedAt: body.producedAt !== undefined ? (body.producedAt ? new Date(body.producedAt) : null) : undefined,
        quantity: body.quantity !== undefined ? (body.quantity ? Number(body.quantity) : null) : undefined,
        authorizedRegions: body.authorizedRegions !== undefined ? this.parseRegions(body.authorizedRegions) : undefined,
        note: body.note !== undefined ? body.note : undefined,
      },
    });
  }

  @Post('batches/:id/processes')
  @Roles(...BRAND_WRITE_ROLES)
  async addProcess(@Param('id') batchId: string, @Body() body: any, @CurrentUser() user: AuthUser) {
    const batch = await this.prisma.batch.findFirst({ where: { id: batchId, brandId: user.brandId! } });
    if (!batch) throw new NotFoundException('批次不存在');
    if (!body.stage) throw new BadRequestException('请选择工序阶段');
    return this.prisma.processStep.create({
      data: {
        batchId,
        stage: String(body.stage).trim(),
        at: body.at ? new Date(body.at) : new Date(),
        location: body.location?.trim() || null,
        operator: body.operator?.trim() || null,
        note: body.note?.trim() || null,
        photoUrl: body.photoUrl?.trim() || null,
      },
    });
  }

  @Delete('batches/:batchId/processes/:stepId')
  @Roles(...BRAND_WRITE_ROLES)
  async deleteProcess(@Param('batchId') batchId: string, @Param('stepId') stepId: string, @CurrentUser() user: AuthUser) {
    const batch = await this.prisma.batch.findFirst({ where: { id: batchId, brandId: user.brandId! } });
    if (!batch) throw new NotFoundException('批次不存在');
    await this.prisma.processStep.deleteMany({ where: { id: stepId, batchId } });
    return { ok: true };
  }

  // ==================== DEALERS ====================
  @Get('dealers')
  async listDealers(@CurrentUser() user: AuthUser) {
    const [dealers, scans] = await Promise.all([
      this.prisma.dealer.findMany({
        where: { brandId: user.brandId! },
        orderBy: { createdAt: 'desc' },
        include: { parent: { select: { id: true, name: true } } },
      }),
      this.prisma.scanLog.findMany({
        where: { brandId: user.brandId!, province: { not: null } },
        select: { province: true },
      }),
    ]);

    return dealers.map((d) => ({
      ...d,
      regionScanCount: scans.filter((s) => s.province && d.regions.includes(s.province)).length,
    }));
  }

  @Post('dealers')
  @Roles(UserRole.BRAND_ADMIN)
  async createDealer(@Body() body: any, @CurrentUser() user: AuthUser) {
    if (!body.name || !body.level) throw new BadRequestException('请填写经销商名称与类型');
    if (body.parentId && !await this.prisma.dealer.findFirst({ where: { id: body.parentId, brandId: user.brandId! } }))
      throw new BadRequestException('上级经销商不属于当前品牌');
    return this.prisma.dealer.create({
      data: {
        brandId: user.brandId!,
        name: String(body.name).trim(),
        level: String(body.level).trim(),
        regions: this.parseRegions(body.regions),
        address: body.address?.trim() || null,
        since: body.since ? new Date(body.since) : null,
        contact: body.contact?.trim() || null,
        parentId: body.parentId || null,
      },
    });
  }

  @Patch('dealers/:id')
  @Roles(UserRole.BRAND_ADMIN)
  async updateDealer(@Param('id') id: string, @Body() body: any, @CurrentUser() user: AuthUser) {
    const existing = await this.prisma.dealer.findFirst({ where: { id, brandId: user.brandId! } });
    if (!existing) throw new NotFoundException('经销商不存在');
    if (body.parentId && !await this.prisma.dealer.findFirst({ where: { id: body.parentId, brandId: user.brandId! } }))
      throw new BadRequestException('上级经销商不属于当前品牌');
    return this.prisma.dealer.update({
      where: { id },
      data: {
        name: body.name !== undefined ? String(body.name).trim() : undefined,
        level: body.level !== undefined ? String(body.level).trim() : undefined,
        regions: body.regions !== undefined ? this.parseRegions(body.regions) : undefined,
        address: body.address !== undefined ? body.address : undefined,
        since: body.since !== undefined ? (body.since ? new Date(body.since) : null) : undefined,
        contact: body.contact !== undefined ? body.contact : undefined,
        parentId: body.parentId !== undefined ? body.parentId || null : undefined,
      },
    });
  }

  // ==================== REPORTS ====================
  @Get('reports')
  listReports(@CurrentUser() user: AuthUser) {
    return this.prisma.report.findMany({
      where: { brandId: user.brandId! },
      orderBy: { createdAt: 'desc' },
      include: {
        batch: {
          select: { id: true, code: true, product: { select: { name: true, styleNo: true } } },
        },
      },
    });
  }

  @Post('reports')
  @Roles(...BRAND_WRITE_ROLES)
  async createReport(@Body() body: any, @CurrentUser() user: AuthUser) {
    if (!body.batchId || !body.title || !body.lab) {
      throw new BadRequestException('请填写关联批次、报告名称与检测机构');
    }
    const batch = await this.prisma.batch.findFirst({ where: { id: body.batchId, brandId: user.brandId! } });
    if (!batch) throw new BadRequestException('关联批次不存在');
    return this.prisma.report.create({
      data: {
        brandId: user.brandId!,
        batchId: body.batchId,
        title: String(body.title).trim(),
        lab: String(body.lab).trim(),
        standard: body.standard?.trim() || null,
        conclusion: body.conclusion || '合格',
        issuedAt: body.issuedAt ? new Date(body.issuedAt) : null,
        expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
        summary: body.summary?.trim() || null,
        fileUrl: body.fileUrl?.trim() || null,
        items: Array.isArray(body.items) ? body.items : [],
      },
    });
  }

  @Patch('reports/:id')
  @Roles(...BRAND_WRITE_ROLES)
  async updateReport(@Param('id') id: string, @Body() body: any, @CurrentUser() user: AuthUser) {
    const existing = await this.prisma.report.findFirst({ where: { id, brandId: user.brandId! } });
    if (!existing) throw new NotFoundException('报告不存在');
    if (body.batchId !== undefined && !await this.prisma.batch.findFirst({ where: { id: body.batchId, brandId: user.brandId! } }))
      throw new BadRequestException('批次不属于当前品牌');
    return this.prisma.report.update({
      where: { id },
      data: {
        batchId: body.batchId,
        title: body.title,
        lab: body.lab,
        standard: body.standard,
        conclusion: body.conclusion,
        issuedAt: body.issuedAt !== undefined ? (body.issuedAt ? new Date(body.issuedAt) : null) : undefined,
        expiresAt: body.expiresAt !== undefined ? (body.expiresAt ? new Date(body.expiresAt) : null) : undefined,
        summary: body.summary,
        fileUrl: body.fileUrl,
        items: Array.isArray(body.items) ? body.items : undefined,
      },
    });
  }

  private parseRegions(raw: unknown): string[] {
    if (Array.isArray(raw)) return raw.map((s) => String(s).trim()).filter(Boolean);
    return String(raw || '')
      .split(/[\/,、，\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
}
