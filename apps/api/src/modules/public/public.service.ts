import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import * as crypto from 'crypto';
import { DEFAULT_RISK_CONFIG, normalizeCode, RiskConfig } from '@trace/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import { GeoService } from '../../common/geo/geo.service';

@Injectable()
export class PublicService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly geo: GeoService,
  ) {}

  private hashPin(pin: string): string {
    return crypto.createHash('sha256').update(pin.trim().toUpperCase()).digest('hex');
  }

  async getPlatformSite() {
    const [setting, brands] = await Promise.all([
      this.prisma.platformSetting.findUnique({ where: { id: 'default' } }),
      this.prisma.brand.findMany({
        where: { status: 'ACTIVE', OR: [
          { isSelfOperated: false }, { products: { some: { isArchived: false } } },
        ] },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          slug: true,
          name: true,
          englishName: true,
          logoUrl: true,
          description: true,
          theme: true,
          codePrefix: true,
        },
      }),
    ]);

    // Pick demo codes from first active brand for quick experience
    const demoCodes = [
      { code: 'CZ-WC-B2401-0007', label: '正常（含防伪码 8866）', tone: 'ok' },
      { code: 'CZ-SH-B2402-0005', label: '未激活', tone: 'warn' },
      { code: 'CZ-KN-B2403-0011', label: '已冻结', tone: 'bad' },
      { code: 'CZ-WC-B2401-0023', label: '已作废', tone: 'bad' },
      { code: 'QS-UN-B2410-0001', label: '校园品牌示例', tone: 'ok' },
    ];

    const featuredProducts = await this.prisma.product.findMany({
      where: { isArchived: false, brand: { status: 'ACTIVE' } },
      take: 6,
      orderBy: { createdAt: 'asc' },
      include: {
        brand: { select: { slug: true, name: true, theme: true } },
        _count: { select: { batches: true } },
        codes: { where: { kind: 'ITEM' }, take: 1, select: { code: true } },
      },
    });

    return {
      platform: setting || {
        platformName: '衣迹服装溯源平台',
        englishName: 'YIJITRACE PLATFORM',
        announcement: null,
      },
      brands,
      demoCodes,
      featuredProducts: featuredProducts.map((p) => ({
        id: p.id,
        name: p.name,
        styleNo: p.styleNo,
        category: p.category,
        fabric: p.fabric,
        image: p.image,
        brand: p.brand,
        batchCount: p._count.batches,
        sampleCode: p.codes[0]?.code || null,
      })),
    };
  }

  async getBrandPage(slug: string) {
    const brand = await this.prisma.brand.findUnique({
      where: { slug },
      select: {
        id: true,
        slug: true,
        name: true,
        englishName: true,
        logoUrl: true,
        description: true,
        servicePhone: true,
        website: true,
        theme: true,
        status: true,
        codePrefix: true,
      },
    });
    if (!brand || brand.status !== 'ACTIVE') {
      throw new NotFoundException('品牌主页不存在或已暂停');
    }

    const products = await this.prisma.product.findMany({
      where: { brandId: brand.id, isArchived: false },
      orderBy: { createdAt: 'asc' },
      take: 12,
      include: {
        _count: { select: { batches: true } },
        codes: { where: { kind: 'ITEM' }, take: 1, select: { code: true } },
      },
    });

    return {
      brand,
      products: products.map((p) => ({
        id: p.id,
        name: p.name,
        styleNo: p.styleNo,
        category: p.category,
        fabric: p.fabric,
        image: p.image,
        batchCount: p._count.batches,
        sampleCode: p.codes[0]?.code || null,
      })),
    };
  }

  async verifyCode(
    rawCode: string,
    opts: {
      pin?: string;
      ip?: string;
      ua?: string;
      lat?: number;
      lng?: number;
      headers?: Record<string, string | string[] | undefined>;
    },
  ) {
    const code = normalizeCode(rawCode);
    if (!code || !/^[A-Z0-9-]{6,48}$/.test(code)) {
      throw new BadRequestException('溯源码格式不正确，仅支持字母、数字与连字符');
    }

    const geo = this.geo.resolve(opts.ip, opts.headers);
    const rec = await this.prisma.traceCode.findUnique({
      where: { code },
      include: {
        brand: true,
        product: true,
        batch: {
          include: {
            processes: { orderBy: [{ at: 'asc' }, { sortOrder: 'asc' }] },
            reports: { orderBy: { issuedAt: 'desc' } },
          },
        },
        dealer: true,
        logisticsEvents: {
          orderBy: { at: 'asc' },
          include: { dealer: { select: { name: true, address: true } } },
        },
      },
    });

    if (!rec) {
      await this.prisma.scanLog.create({
        data: {
          code,
          ip: opts.ip || null,
          province: geo.province,
          city: geo.city,
          lat: opts.lat ?? null,
          lng: opts.lng ?? null,
          ua: opts.ua?.slice(0, 240) || null,
          source: opts.lat != null ? 'geo' : 'web',
          result: 'NOTFOUND',
        },
      });
      const appeals = await this.prisma.appeal.findMany({
        where: { code },
        orderBy: { createdAt: 'desc' },
        select: { id: true, status: true, reply: true, createdAt: true },
      });
      return {
        code,
        status: 'NOTFOUND',
        brand: null,
        requiresPin: false,
        pinVerified: null,
        scansCount: 1,
        firstScanAt: new Date().toISOString(),
        appeals,
        warnings: [],
      };
    }

    const riskCfg: RiskConfig = {
      ...DEFAULT_RISK_CONFIG,
      ...((rec.brand.riskConfig as Partial<RiskConfig>) || {}),
    };

    // Determine allowed regions: dealer regions take priority if assigned, else batch authorizedRegions
    const allowedRegions =
      rec.dealer && rec.dealer.regions.length > 0
        ? rec.dealer.regions
        : rec.batch.authorizedRegions || [];

    const isCrossRegion =
      riskCfg.enableCrossRegionAlert &&
      !!geo.province &&
      allowedRegions.length > 0 &&
      !allowedRegions.includes(geo.province);

    // Optional anti-counterfeit PIN verification
    let pinVerified: boolean | null = null;
    const requiresPin = !!rec.verifyPinHash;
    let currentStatus = rec.status;
    if (requiresPin && opts.pin) {
      if (this.hashPin(opts.pin) === rec.verifyPinHash) {
        pinVerified = true;
      } else {
        pinVerified = false;
        const nextFails = rec.pinFailCount + 1;
        const shouldFreeze = nextFails >= riskCfg.maxPinFailures && rec.status === 'ACTIVE';
        await this.prisma.traceCode.update({
          where: { id: rec.id },
          data: {
            pinFailCount: nextFails,
            status: shouldFreeze ? 'FROZEN' : rec.status,
          },
        });
        if (shouldFreeze) currentStatus = 'FROZEN';
      }
    }

    const riskFlags: string[] = [];
    if (isCrossRegion) riskFlags.push('CROSS_REGION');
    if (pinVerified === false) riskFlags.push('PIN_MISMATCH');

    const scanLog = await this.prisma.scanLog.create({
      data: {
        brandId: rec.brandId,
        codeId: rec.id,
        code,
        ip: opts.ip || null,
        province: geo.province,
        city: geo.city,
        lat: opts.lat ?? null,
        lng: opts.lng ?? null,
        ua: opts.ua?.slice(0, 240) || null,
        source: opts.lat != null ? 'geo' : 'web',
        result: currentStatus,
        isCrossRegion,
        riskFlags,
      },
    });

    const [scans, appeals, containedCount] = await Promise.all([
      this.prisma.scanLog.findMany({
        where: { code },
        orderBy: { at: 'asc' },
        select: { id: true, at: true, province: true, city: true, lat: true, lng: true, isCrossRegion: true },
      }),
      this.prisma.appeal.findMany({
        where: { code },
        orderBy: { createdAt: 'desc' },
        select: { id: true, status: true, reply: true, createdAt: true },
      }),
      rec.kind === 'CARTON'
        ? this.prisma.traceCode.count({ where: { parentCode: code } })
        : Promise.resolve(0),
    ]);

    const recentSince = Date.now() - riskCfg.recentHours * 3600 * 1000;
    const recentCount = scans.filter((s) => s.at.getTime() >= recentSince).length;
    const crossRegionScans = scans.filter((s) => s.isCrossRegion);
    const locatedScans = scans.filter((s) => s.city || (s.lat != null && s.lng != null));
    const latestLocated = locatedScans.length > 0 ? locatedScans[locatedScans.length - 1] : null;

    const anomalies =
      currentStatus === 'ACTIVE' &&
      (crossRegionScans.length > 0 || recentCount >= riskCfg.recentThreshold || pinVerified === false);

    return {
      code: rec.code,
      scanId: scanLog.id,
      status: currentStatus,
      anomalies,
      requiresPin,
      pinVerified,
      pinHint: rec.pinHint,
      brand: {
        id: rec.brand.id,
        slug: rec.brand.slug,
        name: rec.brand.name,
        englishName: rec.brand.englishName,
        logoUrl: rec.brand.logoUrl,
        servicePhone: rec.brand.servicePhone,
        theme: rec.brand.theme,
      },
      codeInfo: {
        kind: rec.kind,
        status: currentStatus,
        parentCode: rec.parentCode,
        containedCount,
        createdAt: rec.createdAt,
        activatedAt: rec.activatedAt,
      },
      product: {
        id: rec.product.id,
        name: rec.product.name,
        styleNo: rec.product.styleNo,
        category: rec.product.category,
        fabric: rec.product.fabric,
        lining: rec.product.lining,
        execStandard: rec.product.execStandard,
        safety: rec.product.safety,
        colors: rec.product.colors,
        sizes: rec.product.sizes,
        care: rec.product.care,
        image: rec.product.image,
      },
      batch: {
        id: rec.batch.id,
        code: rec.batch.code,
        factory: rec.batch.factory,
        factoryCode: rec.batch.factoryCode,
        producedAt: rec.batch.producedAt,
        quantity: rec.batch.quantity,
        authorizedRegions: rec.batch.authorizedRegions,
        note: rec.batch.note,
        processes: rec.batch.processes,
      },
      reports: rec.batch.reports,
      dealer: rec.dealer
        ? {
            name: rec.dealer.name,
            level: rec.dealer.level,
            regions: rec.dealer.regions,
            address: rec.dealer.address,
            contact: rec.dealer.contact,
          }
        : null,
      logistics: rec.logisticsEvents.map((ev) => ({
        id: ev.id,
        type: ev.type,
        fromLocation: ev.fromLocation,
        toLocation: ev.toLocation,
        dealerName: ev.dealer?.name || null,
        operatorName: ev.operatorName,
        note: ev.note,
        at: ev.at,
      })),
      scanStats: {
        total: scans.length,
        recentCount,
        recentHours: riskCfg.recentHours,
        recentThreshold: riskCfg.recentThreshold,
        firstScanAt: scans[0]?.at || scanLog.at,
        latestLocated,
        crossRegionCount: crossRegionScans.length,
        crossRegionCities: Array.from(new Set(crossRegionScans.map((s) => s.city).filter(Boolean))),
      },
      appeals,
    };
  }

  async updateScanGeo(scanId: string, lat: number, lng: number) {
    await this.prisma.scanLog.updateMany({
      where: { id: scanId },
      data: { lat: Number(lat.toFixed(4)), lng: Number(lng.toFixed(4)), source: 'geo' },
    });
    return { ok: true };
  }

  async submitAppeal(data: {
    code: string;
    type: string;
    contact: string;
    message: string;
    images?: string[];
  }) {
    const code = normalizeCode(data.code);
    const rec = await this.prisma.traceCode.findUnique({ where: { code }, select: { brandId: true } });
    return this.prisma.appeal.create({
      data: {
        brandId: rec?.brandId ?? null,
        code,
        type: data.type.trim(),
        contact: data.contact.trim(),
        message: data.message.trim(),
        images: data.images || [],
        status: 'PENDING',
      },
    });
  }

  async submitBrandApplication(data: {
    brandName: string;
    englishName?: string;
    desiredSlug: string;
    desiredPrefix: string;
    contactName: string;
    contactPhone: string;
    contactEmail?: string;
    licenseUrl?: string;
    trademarkUrl?: string;
    intro?: string;
  }) {
    const slug = data.desiredSlug.trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
    const prefix = data.desiredPrefix.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (slug.length < 2) throw new BadRequestException('品牌标识至少需要 2 位字母或数字');
    if (prefix.length < 2 || prefix.length > 6) throw new BadRequestException('码前缀需为 2~6 位大写字母或数字');

    const [dupSlug, dupPrefix] = await Promise.all([
      this.prisma.brand.findUnique({ where: { slug } }),
      this.prisma.brand.findUnique({ where: { codePrefix: prefix } }),
    ]);
    if (dupSlug) throw new BadRequestException('该品牌标识已被使用，请换一个');
    if (dupPrefix) throw new BadRequestException('该码前缀已被占用，请换一个');

    return this.prisma.brandApplication.create({
      data: {
        brandName: data.brandName.trim(),
        englishName: data.englishName?.trim() || null,
        desiredSlug: slug,
        desiredPrefix: prefix,
        contactName: data.contactName.trim(),
        contactPhone: data.contactPhone.trim(),
        contactEmail: data.contactEmail?.trim() || null,
        licenseUrl: data.licenseUrl || null,
        trademarkUrl: data.trademarkUrl || null,
        intro: data.intro?.trim() || null,
      },
    });
  }
}
