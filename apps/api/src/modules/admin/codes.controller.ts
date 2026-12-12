import { codeYearStart } from '../../common/quotas';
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
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { CodeKind, CodeStatus, UserRole } from '@prisma/client';
import { Response } from 'express';
import * as crypto from 'crypto';
import * as QRCode from 'qrcode';
import archiver from 'archiver';
import { normalizeCode } from '@trace/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.service';
import { BRAND_WRITE_ROLES, BrandScopeGuard, JwtAuthGuard, RolesGuard } from '../../common/auth/auth.guards';
import { AuthUser, CurrentUser, extractClientIp, Roles } from '../../common/auth/auth.decorators';

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function randomSeg(len = 8): string {
  const bytes = crypto.randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) {
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return out;
}

function randomPin(len = 4): string {
  let out = '';
  for (let i = 0; i < len; i++) {
    out += String(crypto.randomInt(0, 10));
  }
  return out;
}

function hashPin(pin: string): string {
  return crypto.createHash('sha256').update(pin.trim().toUpperCase()).digest('hex');
}

@ApiTags('Admin Codes')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, BrandScopeGuard, RolesGuard)
@Controller('admin')
export class CodesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
  ) {}

  @Get('codes')
  async listCodes(
    @CurrentUser() user: AuthUser,
    @Query('q') q?: string,
    @Query('batchId') batchId?: string,
    @Query('status') status?: CodeStatus,
    @Query('kind') kind?: CodeKind,
    @Query('page') page = '1',
    @Query('pageSize') pageSize = '15',
  ) {
    const p = Math.max(1, Number(page) || 1);
    const size = Math.min(100, Math.max(1, Number(pageSize) || 15));
    const where: any = { brandId: user.brandId! };
    if (user.role === UserRole.DEALER_USER && user.dealerId) {
      where.dealerId = user.dealerId;
    }
    if (q) where.code = { contains: normalizeCode(q), mode: 'insensitive' };
    if (batchId) where.batchId = batchId;
    if (status) where.status = status;
    if (kind) where.kind = kind;

    const [total, items] = await Promise.all([
      this.prisma.traceCode.count({ where }),
      this.prisma.traceCode.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (p - 1) * size,
        take: size,
        include: {
          product: { select: { id: true, name: true, styleNo: true } },
          batch: { select: { id: true, code: true } },
          dealer: { select: { id: true, name: true } },
          _count: { select: { scans: true } },
        },
      }),
    ]);

    return { total, page: p, pageSize: size, items: items.map(({ verifyPinHash, ...item }) => item) };
  }

  @Get('code-jobs')
  @Roles(...BRAND_WRITE_ROLES, UserRole.BRAND_WAREHOUSE)
  listJobs(@CurrentUser() user: AuthUser) {
    return this.prisma.codeJob.findMany({
      where: { brandId: user.brandId! },
      orderBy: { createdAt: 'desc' },
      take: 30,
      include: {
        batch: { select: { code: true, product: { select: { name: true } } } },
        createdBy: { select: { displayName: true } },
      },
    });
  }

  @Post('code-jobs')
  @Roles(...BRAND_WRITE_ROLES, UserRole.BRAND_WAREHOUSE)
  async createJob(
    @Body() body: { batchId: string; kind: CodeKind; quantity: number; withPin?: boolean },
    @CurrentUser() user: AuthUser,
    @Req() req: any,
  ) {
    if (typeof body.batchId !== 'string' || !body.batchId.trim()) throw new BadRequestException('请选择生产批次');
    const quantity = Number(body.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50000) {
      throw new BadRequestException('单次赋码数量需在 1 ~ 50,000 之间');
    }

    const [brand, batch, existingCount] = await Promise.all([
      this.prisma.brand.findUnique({ where: { id: user.brandId! } }),
      this.prisma.batch.findFirst({
        where: { id: body.batchId, brandId: user.brandId! },
        include: { product: true },
      }),
      this.prisma.traceCode.count({ where: { brandId: user.brandId!, createdAt: { gte: codeYearStart() } } }),
    ]);

    if (!brand || !batch) throw new BadRequestException('批次不存在');
    if (!(brand.isSelfOperated && brand.unlimitedCodes) && existingCount + quantity > brand.quotaCodes) {
      throw new BadRequestException(`超出品牌年度赋码配额（剩余 ${Math.max(0, brand.quotaCodes - existingCount)} 枚）`);
    }

    const kind: CodeKind = body.kind === CodeKind.CARTON ? CodeKind.CARTON : CodeKind.ITEM;
    const withPin = body.withPin !== false && kind === CodeKind.ITEM;

    const styleShort = (batch.product.styleNo.split('-')[1] || 'GN').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4) || 'GN';
    const prefix =
      kind === CodeKind.CARTON
        ? `${brand.codePrefix}-CTN-${batch.code}`
        : `${brand.codePrefix}-${styleShort}-${batch.code}`;

    if (!/^[A-Z0-9-]+$/.test(prefix) || prefix.length + (kind === CodeKind.CARTON ? 7 : 9) > 48)
      throw new BadRequestException('批次号过长或含特殊字符，请使用较短的字母、数字和连字符');

    const job = await this.prisma.codeJob.create({
      data: {
        brandId: brand.id,
        batchId: batch.id,
        kind,
        quantity,
        withPin,
        status: 'PROCESSING',
        createdById: user.id,
      },
    });

    const defaultCarton =
      kind === CodeKind.ITEM
        ? await this.prisma.traceCode.findFirst({
            where: { brandId: brand.id, batchId: batch.id, kind: CodeKind.CARTON },
            orderBy: { createdAt: 'desc' },
          })
        : null;

    const baseUrl = (this.config.get<string>('PUBLIC_BASE_URL') || 'http://localhost:5173').replace(/\/$/, '');
    const rows: Array<{
      brandId: string;
      code: string;
      kind: CodeKind;
      status: CodeStatus;
      productId: string;
      batchId: string;
      jobId: string;
      parentCode: string | null;
      verifyPinHash: string | null;
      pinHint: string | null;
    }> = [];

    const plainExportRows: Array<{ code: string; url: string; pin: string }> = [];
    const seen = new Set<string>();
    while (rows.length < quantity) {
      const code = `${prefix}-${randomSeg(kind === CodeKind.CARTON ? 6 : 8)}`;
      if (seen.has(code)) continue;
      seen.add(code);
      const pin = withPin ? randomPin(4) : '';
      rows.push({
        brandId: brand.id,
        code,
        kind,
        status: CodeStatus.UNACTIVATED,
        productId: batch.productId,
        batchId: batch.id,
        jobId: job.id,
        parentCode: kind === CodeKind.ITEM ? defaultCarton?.code || null : null,
        verifyPinHash: pin ? hashPin(pin) : null,
        pinHint: pin ? `防伪码末位 *${pin.slice(-1)}` : null,
      });
      plainExportRows.push({ code, url: `${baseUrl}/t/${code}`, pin });
    }

    // Batch insert in chunks of 1000
    for (let i = 0; i < rows.length; i += 1000) {
      await this.prisma.traceCode.createMany({
        data: rows.slice(i, i + 1000),
        skipDuplicates: true,
      });
    }

    const completed = await this.prisma.codeJob.update({
      where: { id: job.id },
      data: {
        status: 'COMPLETED',
        createdCount: rows.length,
        completedAt: new Date(),
      },
    });

    await this.audit.log({
      brandId: brand.id,
      userId: user.id,
      action: 'GENERATE_CODES',
      entity: 'CodeJob',
      entityId: job.id,
      detail: { batchCode: batch.code, kind, quantity: rows.length, withPin },
      ip: extractClientIp(req),
    });

    return {
      job: completed,
      previewSamples: plainExportRows.slice(0, 10),
    };
  }

  @Get('code-jobs/:id/export')
  @Roles(...BRAND_WRITE_ROLES, UserRole.BRAND_WAREHOUSE)
  async exportJob(
    @Param('id') id: string,
    @Query('format') format = 'csv',
    @CurrentUser() user: AuthUser,
    @Res() res: Response,
  ) {
    const job = await this.prisma.codeJob.findFirst({
      where: { id, brandId: user.brandId! },
      include: { batch: true },
    });
    if (!job) throw new NotFoundException('赋码任务不存在');

    const codes = await this.prisma.traceCode.findMany({
      where: { jobId: job.id, brandId: user.brandId! },
      orderBy: { createdAt: 'asc' },
      select: { code: true, kind: true, status: true, parentCode: true, createdAt: true },
    });

    const baseUrl = (this.config.get<string>('PUBLIC_BASE_URL') || 'http://localhost:5173').replace(/\/$/, '');

    if (format === 'zip') {
      const limitCodes = codes.slice(0, 200);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="qr-pack-${job.batch.code}-${job.id.slice(-6)}.zip"`);
      const archive = archiver('zip', { zlib: { level: 6 } });
      archive.pipe(res);

      let csv = '\uFEFFcode,url,kind,parentCode\n';
      for (const c of limitCodes) {
        const url = `${baseUrl}/t/${c.code}`;
        csv += `${c.code},${url},${c.kind},${c.parentCode || ''}\n`;
        const pngBuf = await QRCode.toBuffer(url, { width: 320, margin: 2 });
        archive.append(pngBuf, { name: `qr/${c.code}.png` });
      }
      archive.append(csv, { name: 'manifest.csv' });
      await archive.finalize();
      return;
    }

    const lines = ['\uFEFFcode,url,kind,status,parentCode,createdAt'];
    for (const c of codes) {
      lines.push(
        `${c.code},${baseUrl}/t/${c.code},${c.kind},${c.status},${c.parentCode || ''},${c.createdAt.toISOString()}`,
      );
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="codes-${job.batch.code}-${job.id.slice(-6)}.csv"`);
    res.send(lines.join('\n'));
  }

  @Patch('codes/:code/status')
  @Roles(...BRAND_WRITE_ROLES, UserRole.BRAND_WAREHOUSE)
  async updateStatus(
    @Param('code') rawCode: string,
    @Body() body: { status: CodeStatus },
    @CurrentUser() user: AuthUser,
    @Req() req: any,
  ) {
    const code = normalizeCode(rawCode);
    const rec = await this.prisma.traceCode.findFirst({ where: { code, brandId: user.brandId! } });
    if (!rec) throw new NotFoundException('溯源码不存在');
    if (rec.status === CodeStatus.VOID && body.status !== CodeStatus.VOID) {
      throw new BadRequestException('已作废的码无法恢复');
    }

    const updated = await this.prisma.traceCode.update({
      where: { id: rec.id },
      data: {
        status: body.status,
        activatedAt: body.status === CodeStatus.ACTIVE ? rec.activatedAt || new Date() : rec.activatedAt,
        pinFailCount: body.status === CodeStatus.ACTIVE ? 0 : rec.pinFailCount,
      },
    });

    await this.audit.log({
      brandId: user.brandId,
      userId: user.id,
      action: 'UPDATE_CODE_STATUS',
      entity: 'TraceCode',
      entityId: rec.id,
      detail: { code, from: rec.status, to: body.status },
      ip: extractClientIp(req),
    });
    return updated;
  }

  @Post('codes/batch-status')
  @Roles(...BRAND_WRITE_ROLES, UserRole.BRAND_WAREHOUSE)
  async batchUpdateStatus(
    @Body() body: { codes?: string[]; batchId?: string; jobId?: string; status: CodeStatus },
    @CurrentUser() user: AuthUser,
    @Req() req: any,
  ) {
    const where: any = { brandId: user.brandId!, status: { not: CodeStatus.VOID } };
    if (body.jobId !== undefined) {
      if (typeof body.jobId !== 'string' || !body.jobId || body.status !== CodeStatus.ACTIVE)
        throw new BadRequestException('仅可激活指定赋码任务');
      where.jobId = body.jobId;
      where.status = CodeStatus.UNACTIVATED;
    } else if (body.codes && body.codes.length > 0) {
      where.code = { in: body.codes.map(normalizeCode) };
    } else if (body.batchId) {
      where.batchId = body.batchId;
    } else {
      throw new BadRequestException('请指定要操作的溯源码或批次');
    }

    const result = await this.prisma.traceCode.updateMany({
      where,
      data: {
        status: body.status,
        ...(body.status === CodeStatus.ACTIVE ? { activatedAt: new Date() } : {}),
      },
    });

    await this.audit.log({
      brandId: user.brandId,
      userId: user.id,
      action: 'BATCH_UPDATE_CODE_STATUS',
      entity: 'TraceCode',
      detail: { count: result.count, status: body.status, batchId: body.batchId, jobId: body.jobId },
      ip: extractClientIp(req),
    });
    return { updatedCount: result.count };
  }

  @Post('codes/bind-carton')
  @Roles(...BRAND_WRITE_ROLES, UserRole.BRAND_WAREHOUSE)
  async bindCarton(
    @Body() body: { cartonCode: string; itemCodes: string[] },
    @CurrentUser() user: AuthUser,
  ) {
    const cartonCode = normalizeCode(body.cartonCode);
    const carton = await this.prisma.traceCode.findFirst({
      where: { code: cartonCode, brandId: user.brandId!, kind: CodeKind.CARTON },
    });
    if (!carton) throw new NotFoundException('箱码不存在');

    const itemCodes = (body.itemCodes || []).map(normalizeCode).filter(Boolean);
    if (!itemCodes.length) throw new BadRequestException('请提供至少一个件码');

    const res = await this.prisma.traceCode.updateMany({
      where: { brandId: user.brandId!, kind: CodeKind.ITEM, code: { in: itemCodes } },
      data: { parentCode: cartonCode },
    });
    return { boundCount: res.count, cartonCode };
  }

  @Get('codes/:code/qr')
  @Roles(...BRAND_WRITE_ROLES, UserRole.BRAND_WAREHOUSE)
  async getQr(@Param('code') rawCode: string, @CurrentUser() user: AuthUser) {
    const code = normalizeCode(rawCode);
    const rec = await this.prisma.traceCode.findFirst({
      where: { code, brandId: user.brandId! },
      include: { product: { select: { name: true } }, batch: { select: { code: true } } },
    });
    if (!rec) throw new NotFoundException('溯源码不存在');
    const baseUrl = (this.config.get<string>('PUBLIC_BASE_URL') || 'http://localhost:5173').replace(/\/$/, '');
    const url = `${baseUrl}/t/${rec.code}`;
    const svg = await QRCode.toString(url, { type: 'svg', margin: 2 });
    return { code: rec.code, url, svg, productName: rec.product.name, batchCode: rec.batch.code };
  }
}
