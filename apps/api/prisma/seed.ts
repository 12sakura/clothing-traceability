import { ensureSelfBrand } from './self-brand';
import { PrismaClient, UserRole, BrandStatus, CodeKind, CodeStatus, AppealStatus, LogisticsType, ApplicationStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';

const prisma = new PrismaClient();

function hashPin(pin: string): string {
  return crypto.createHash('sha256').update(pin.trim().toUpperCase()).digest('hex');
}

function hoursAgo(h: number): Date {
  return new Date(Date.now() - h * 3600 * 1000);
}

function daysAgo(d: number): Date {
  return new Date(Date.now() - d * 86400 * 1000);
}

async function main() {
  console.log('Seeding multi-brand clothing traceability database...');

  // 1. Platform settings
  await prisma.platformSetting.upsert({
    where: { id: 'default' },
    update: {},
    create: {
      id: 'default',
      platformName: '衣迹服装溯源平台',
      englishName: 'YIJITRACE PLATFORM',
      agreement: '欢迎入驻衣迹服装溯源平台。品牌方须确保登记的产品档案、生产批次、工序及质检报告真实有效。',
      announcement: '平台已支持多品牌独立空间、手机扫码出入库与 5 套消费者端主题风格。',
    },
  });

  // 2. Plans
  const freePlan = await prisma.platformPlan.upsert({
    where: { code: 'starter' },
    update: {},
    create: {
      code: 'starter',
      name: '标准版',
      description: '适合成长型服装品牌，含 10 万枚年度赋码配额',
      maxCodes: 100000,
      maxStorageMb: 1024,
      pricePerYear: 0,
      isDefault: true,
    },
  });

  const proPlan = await prisma.platformPlan.upsert({
    where: { code: 'enterprise' },
    update: {},
    create: {
      code: 'enterprise',
      name: '旗舰版',
      description: '适合多渠道/连锁品牌，含 100 万枚赋码配额、开放 API',
      maxCodes: 1000000,
      maxStorageMb: 10240,
      pricePerYear: 19800,
      isDefault: false,
    },
  });

  // 3. Platform Admin
  const platformUser = process.env.SEED_PLATFORM_ADMIN_USER || 'platform';
  const platformPass = process.env.SEED_PLATFORM_ADMIN_PASS || 'Platform@2024';
  const production = process.env.SEED_DEMO === 'false';
  if (production) {
    const existing = await prisma.user.findFirst({ where: { role: UserRole.PLATFORM_ADMIN } });
    if (existing) {
      await ensureSelfBrand(prisma);
      return;
    }
    if (platformPass === 'Platform@2024' || platformPass.trim().length < 8 || Buffer.byteLength(platformPass) > 72)
      throw new Error('首次部署请设置独立的 SEED_PLATFORM_ADMIN_PASS（至少 8 位，最多 72 字节）');
    if (await prisma.user.findUnique({ where: { username: platformUser } }))
      throw new Error('平台管理员账号名已被占用');
  }
  await prisma.user.upsert({
    where: { username: platformUser },
    update: {},
    create: {
      username: platformUser,
      passwordHash: await bcrypt.hash(platformPass, 10),
      displayName: '平台超级管理员',
      email: 'platform@example.com',
      role: UserRole.PLATFORM_ADMIN,
    },
  });

  await ensureSelfBrand(prisma);
  if (production) return;

  // 4. Demo Brand 1: 澄织服饰 (Atelier)
  const czBrand = await prisma.brand.upsert({
    where: { slug: 'chengzhi' },
    update: {},
    create: {
      slug: 'chengzhi',
      name: '澄织服饰',
      englishName: 'CHENGZHI ATELIER',
      codePrefix: 'CZ',
      description: '示范品牌：专注羊毛、羊绒与长绒棉成衣，全链路一物一码溯源。',
      servicePhone: '400-800-2401',
      theme: 'atelier',
      status: BrandStatus.ACTIVE,
      planId: proPlan.id,
      quotaCodes: proPlan.maxCodes,
      riskConfig: { recentHours: 24, recentThreshold: 3, maxPinFailures: 5, enableCrossRegionAlert: true },
    },
  });

  // 5. Demo Brand 2: 青松校园 (School theme)
  const qsBrand = await prisma.brand.upsert({
    where: { slug: 'qingsong' },
    update: {},
    create: {
      slug: 'qingsong',
      name: '青松校园服饰',
      englishName: 'QINGSONG CAMPUS',
      codePrefix: 'QS',
      description: '示范品牌：中小学校服与运动园服，面料安全检测批次公开可查。',
      servicePhone: '400-800-3100',
      theme: 'school',
      status: BrandStatus.ACTIVE,
      planId: freePlan.id,
      quotaCodes: freePlan.maxCodes,
      riskConfig: { recentHours: 24, recentThreshold: 3, maxPinFailures: 5, enableCrossRegionAlert: true },
    },
  });

  // Brand Users
  const czAdminPass = await bcrypt.hash('cz-2024', 10);
  await prisma.user.upsert({
    where: { username: 'admin' },
    update: {},
    create: {
      username: 'admin',
      passwordHash: czAdminPass,
      displayName: '澄织管理员',
      role: UserRole.BRAND_ADMIN,
      brandId: czBrand.id,
    },
  });

  await prisma.user.upsert({
    where: { username: 'qingsong_admin' },
    update: {},
    create: {
      username: 'qingsong_admin',
      passwordHash: await bcrypt.hash('qs-2024', 10),
      displayName: '青松管理员',
      role: UserRole.BRAND_ADMIN,
      brandId: qsBrand.id,
    },
  });

  // Skip re-seeding domain records if already present
  const existingProducts = await prisma.product.count({ where: { brandId: czBrand.id } });
  if (existingProducts > 0) {
    console.log('Seed data already exists, skipping domain seed.');
    return;
  }

  // Factories for Brand 1
  const f1 = await prisma.factory.create({
    data: { brandId: czBrand.id, code: 'HZ-CZ-01', name: '湖州澄织一厂', location: '浙江湖州', contact: '0572-2001001' },
  });
  const f2 = await prisma.factory.create({
    data: { brandId: czBrand.id, code: 'NT-CZ-03', name: '南通织造合作厂', location: '江苏南通', contact: '0513-8500202' },
  });
  const f3 = await prisma.factory.create({
    data: { brandId: czBrand.id, code: 'TX-CZ-02', name: '桐乡羊绒车间', location: '浙江桐乡', contact: '0573-8800303' },
  });

  // Products for Brand 1
  const pCoat = await prisma.product.create({
    data: {
      brandId: czBrand.id,
      name: '双面呢羊毛大衣',
      styleNo: 'CZ-WC-2401',
      category: '大衣',
      fabric: '90% 羊毛 · 10% 山羊绒',
      lining: '100% 粘纤里布',
      execStandard: 'GB/T 2665-2017',
      safety: 'GB 18401 B 类（直接接触皮肤）',
      colors: '雾灰 / 靛蓝',
      sizes: 'S / M / L / XL',
      care: '建议干洗；不可漂白；中温熨烫；平摊晾干',
      image: '/assets/stock/coat.svg',
    },
  });

  const pShirt = await prisma.product.create({
    data: {
      brandId: czBrand.id,
      name: '精梳棉府绸衬衫',
      styleNo: 'CZ-SH-2402',
      category: '衬衫',
      fabric: '100% 长绒棉',
      lining: '无里布',
      execStandard: 'GB/T 2660-2017',
      safety: 'GB 18401 B 类（直接接触皮肤）',
      colors: '月白 / 墨黑',
      sizes: 'S / M / L / XL / XXL',
      care: '机洗温和；与浅色衣物分开洗涤；中温熨烫',
      image: '/assets/stock/shirt.svg',
    },
  });

  const pKnit = await prisma.product.create({
    data: {
      brandId: czBrand.id,
      name: '羊绒圆领针织衫',
      styleNo: 'CZ-KN-2403',
      category: '针织衫',
      fabric: '100% 山羊绒',
      lining: '无里布',
      execStandard: 'FZ/T 73009-2021',
      safety: 'GB 18401 B 类（直接接触皮肤）',
      colors: '燕麦 / 炭灰',
      sizes: 'S / M / L',
      care: '建议手洗；平摊晾干；低温蒸汽熨烫；避免悬挂',
      image: '/assets/stock/sweater.svg',
    },
  });

  // Dealers for Brand 1
  const d1 = await prisma.dealer.create({
    data: { brandId: czBrand.id, name: '澄织直营 · 上海静安店', level: '直营', regions: ['上海'], address: '上海市静安区南京西路 1288 号', since: new Date('2022-03-01'), contact: '021-6288 0001' },
  });
  const d2 = await prisma.dealer.create({
    data: { brandId: czBrand.id, name: '华东授权 · 杭州湖滨集合店', level: '授权经销', regions: ['浙江'], address: '杭州市上城区延安路 258 号', since: new Date('2022-09-15'), contact: '0571-8700 1122' },
  });
  await prisma.dealer.create({
    data: { brandId: czBrand.id, name: '华北授权 · 北京朝阳买手店', level: '授权经销', regions: ['北京'], address: '北京市朝阳区三里屯路 19 号', since: new Date('2023-04-08'), contact: '010-6500 3388' },
  });
  await prisma.dealer.create({
    data: { brandId: czBrand.id, name: '华南授权 · 广州天河精品店', level: '授权经销', regions: ['广东'], address: '广州市天河区天河路 383 号', since: new Date('2023-11-20'), contact: '020-3800 6677' },
  });

  // Batches + Processes
  const b1 = await prisma.batch.create({
    data: {
      brandId: czBrand.id,
      code: 'B2401',
      productId: pCoat.id,
      factoryId: f1.id,
      factory: f1.name,
      factoryCode: f1.code,
      producedAt: new Date('2024-08-24'),
      quantity: 1200,
      authorizedRegions: ['上海', '江苏', '浙江'],
      note: '2024 秋冬首批双面呢大衣，首检与终检各一次。',
      processes: {
        create: [
          { stage: '原料入库', at: new Date('2024-07-28'), location: '湖州原料仓', operator: '张岚', note: '澳大利亚羊毛条入库，检验合格。', sortOrder: 1 },
          { stage: '纺纱织造', at: new Date('2024-08-02'), location: '湖州澄织一厂 · 织造一车间', operator: '周应', note: '双面呢织造，雾灰色号。', sortOrder: 2 },
          { stage: '裁剪', at: new Date('2024-08-08'), location: '湖州澄织一厂 · 裁剪二组', operator: '沈倩', note: '按 CZ-WC-2401 版型裁剪。', sortOrder: 3 },
          { stage: '缝制', at: new Date('2024-08-14'), location: '湖州澄织一厂 · 缝制三组', operator: '李红梅', note: '手工缲边，关键工序双人复核。', sortOrder: 4 },
          { stage: '整烫', at: new Date('2024-08-20'), location: '湖州澄织一厂 · 整烫组', operator: '王建国', note: '中温定型，自然冷却。', sortOrder: 5 },
          { stage: '质检', at: new Date('2024-08-24'), location: '湖州澄织一厂 · 质检室', operator: '陈晓', note: '外观、尺寸与辅料全检，抽检合格。', sortOrder: 6 },
          { stage: '包装赋码', at: new Date('2024-08-27'), location: '湖州澄织一厂 · 包装线', operator: '赵敏', note: '一物一码，吊牌赋码并关联箱码。', sortOrder: 7 },
          { stage: '出库物流', at: new Date('2024-08-30'), location: '湖州中心仓', operator: '物流部', note: '发往华东直营与授权门店。', sortOrder: 8 },
        ],
      },
    },
  });

  const b2 = await prisma.batch.create({
    data: {
      brandId: czBrand.id,
      code: 'B2402',
      productId: pShirt.id,
      factoryId: f2.id,
      factory: f2.name,
      factoryCode: f2.code,
      producedAt: new Date('2024-09-08'),
      quantity: 3000,
      authorizedRegions: ['上海', '江苏', '浙江', '北京'],
      note: '精梳棉府绸衬衫，长绒棉面料，四季常销款。',
      processes: {
        create: [
          { stage: '原料入库', at: new Date('2024-08-20'), location: '南通原料仓', operator: '顾伟', note: '长绒棉纱线入库，批次留样。', sortOrder: 1 },
          { stage: '纺纱织造', at: new Date('2024-08-24'), location: '南通织造合作厂 · 织造车间', operator: '陆萍', note: '高支府绸织造，密度复检合格。', sortOrder: 2 },
          { stage: '质检', at: new Date('2024-09-08'), location: '南通织造合作厂 · 质检区', operator: '孙丽', note: '按 AQL 2.5 抽检，合格。', sortOrder: 3 },
          { stage: '包装赋码', at: new Date('2024-09-10'), location: '南通织造合作厂 · 包装线', operator: '郑洁', note: '吊牌赋码，箱码与件码绑定。', sortOrder: 4 },
        ],
      },
    },
  });

  const b3 = await prisma.batch.create({
    data: {
      brandId: czBrand.id,
      code: 'B2403',
      productId: pKnit.id,
      factoryId: f3.id,
      factory: f3.name,
      factoryCode: f3.code,
      producedAt: new Date('2024-09-22'),
      quantity: 800,
      authorizedRegions: ['上海', '江苏', '浙江', '广东'],
      note: '羊绒圆领针织衫，小批量精工生产。',
      processes: {
        create: [
          { stage: '原料入库', at: new Date('2024-09-01'), location: '桐乡羊绒仓', operator: '费敏', note: '内蒙古山羊绒入库，纤维长度检验合格。', sortOrder: 1 },
          { stage: '缝制', at: new Date('2024-09-15'), location: '桐乡羊绒车间 · 缝盘组', operator: '林芳', note: '套口缝合，肩线加固。', sortOrder: 2 },
          { stage: '质检', at: new Date('2024-09-22'), location: '桐乡羊绒车间 · 质检台', operator: '徐磊', note: '起球与尺寸检验，合格。', sortOrder: 3 },
          { stage: '出库物流', at: new Date('2024-09-26'), location: '桐乡中心仓', operator: '物流部', note: '发往华东与华南授权门店。', sortOrder: 4 },
        ],
      },
    },
  });

  // Reports
  await prisma.report.createMany({
    data: [
      {
        brandId: czBrand.id,
        batchId: b1.id,
        title: '双面呢羊毛大衣 · 批次检验报告',
        lab: '国家纺织服装产品质量检验检测中心（杭州）',
        standard: 'GB/T 2665-2017；GB 18401-2010',
        conclusion: '合格',
        issuedAt: new Date('2024-08-29'),
        summary: '本批次抽样检验项目均符合标准要求。',
        items: [
          { name: '纤维含量', requirement: '羊毛 90% ±5', result: '羊毛 89.6% / 山羊绒 10.4%', pass: true },
          { name: '耐摩擦色牢度', requirement: '≥ 3 级', result: '4 级', pass: true },
          { name: '甲醛含量', requirement: '≤ 75 mg/kg', result: '未检出', pass: true },
          { name: 'pH 值', requirement: '4.0 – 8.5', result: '6.4', pass: true },
        ],
      },
      {
        brandId: czBrand.id,
        batchId: b2.id,
        title: '精梳棉府绸衬衫 · 批次检验报告',
        lab: '国家纺织服装产品质量检验检测中心（杭州）',
        standard: 'GB/T 2660-2017；GB 18401-2010',
        conclusion: '合格',
        issuedAt: new Date('2024-09-09'),
        summary: '本批次抽样检验项目均符合标准要求。',
        items: [
          { name: '纤维含量', requirement: '棉 100%', result: '棉 100%', pass: true },
          { name: '撕破强力', requirement: '≥ 10 N', result: '14.2 N', pass: true },
          { name: '甲醛含量', requirement: '≤ 75 mg/kg', result: '未检出', pass: true },
          { name: '水洗尺寸变化率', requirement: '±2.0%', result: '-1.3%', pass: true },
        ],
      },
      {
        brandId: czBrand.id,
        batchId: b3.id,
        title: '羊绒圆领针织衫 · 批次检验报告',
        lab: '浙江省羊绒制品质量检验中心',
        standard: 'FZ/T 73009-2021；GB 18401-2010',
        conclusion: '合格',
        issuedAt: new Date('2024-09-23'),
        summary: '本批次抽样检验项目均符合标准要求。',
        items: [
          { name: '纤维含量', requirement: '山羊绒 100%', result: '山羊绒 100%', pass: true },
          { name: '起球性能', requirement: '≥ 3 级', result: '4 级', pass: true },
          { name: '甲醛含量', requirement: '≤ 75 mg/kg', result: '未检出', pass: true },
        ],
      },
    ],
  });

  // Demo Trace Codes (preserving demo codes from index.html + verify PIN "8866" on hero code)
  const batchMeta = [
    { batch: b1, product: pCoat, short: 'WC', dealer: d1 },
    { batch: b2, product: pShirt, short: 'SH', dealer: d2 },
    { batch: b3, product: pKnit, short: 'KN', dealer: d2 },
  ];

  const createdHeroCodes: Record<string, string> = {};
  for (const bm of batchMeta) {
    const cartonCode = `CZ-CTN-${bm.batch.code}-01`;
    await prisma.traceCode.create({
      data: {
        brandId: czBrand.id,
        code: cartonCode,
        kind: CodeKind.CARTON,
        status: CodeStatus.ACTIVE,
        productId: bm.product.id,
        batchId: bm.batch.id,
        dealerId: bm.dealer.id,
        activatedAt: daysAgo(30),
      },
    });
    for (let i = 1; i <= 25; i++) {
      const codeStr = `CZ-${bm.short}-${bm.batch.code}-${String(i).padStart(4, '0')}`;
      let status: CodeStatus = CodeStatus.ACTIVE;
      let activatedAt: Date | null = daysAgo(29);
      if (codeStr === 'CZ-SH-B2402-0005') {
        status = CodeStatus.UNACTIVATED;
        activatedAt = null;
      } else if (codeStr === 'CZ-KN-B2403-0011') {
        status = CodeStatus.FROZEN;
      } else if (codeStr === 'CZ-WC-B2401-0023') {
        status = CodeStatus.VOID;
      }
      const isHero = codeStr === 'CZ-WC-B2401-0007';
      const rec = await prisma.traceCode.create({
        data: {
          brandId: czBrand.id,
          code: codeStr,
          kind: CodeKind.ITEM,
          status,
          productId: bm.product.id,
          batchId: bm.batch.id,
          parentCode: cartonCode,
          dealerId: bm.dealer.id,
          verifyPinHash: isHero ? hashPin('8866') : undefined,
          pinHint: isHero ? '演示防伪码: 8866' : undefined,
          activatedAt,
        },
      });
      if (isHero) createdHeroCodes[codeStr] = rec.id;
    }
  }

  // Logistics events for hero code
  const heroId = createdHeroCodes['CZ-WC-B2401-0007'];
  if (heroId) {
    await prisma.logisticsEvent.createMany({
      data: [
        { brandId: czBrand.id, codeId: heroId, code: 'CZ-WC-B2401-0007', type: LogisticsType.INBOUND, fromLocation: '湖州澄织一厂', toLocation: '湖州中心仓', operatorName: '赵敏', note: '完工入库', at: daysAgo(28) },
        { brandId: czBrand.id, codeId: heroId, code: 'CZ-WC-B2401-0007', type: LogisticsType.OUTBOUND, fromLocation: '湖州中心仓', toLocation: '澄织直营 · 上海静安店', dealerId: d1.id, operatorName: '物流部', note: '发往华东直营门店', at: daysAgo(25) },
        { brandId: czBrand.id, codeId: heroId, code: 'CZ-WC-B2401-0007', type: LogisticsType.RECEIVE, fromLocation: '湖州中心仓', toLocation: '澄织直营 · 上海静安店', dealerId: d1.id, operatorName: '上海店仓管', note: '门店签收上架', at: daysAgo(24) },
      ],
    });

    // Scans for hero code (including 1 cross-region Chengdu scan)
    await prisma.scanLog.createMany({
      data: [
        { brandId: czBrand.id, codeId: heroId, code: 'CZ-WC-B2401-0007', at: hoursAgo(200), province: '上海', city: '上海', source: 'demo', result: 'ACTIVE', isCrossRegion: false },
        { brandId: czBrand.id, codeId: heroId, code: 'CZ-WC-B2401-0007', at: hoursAgo(140), province: '浙江', city: '杭州', source: 'demo', result: 'ACTIVE', isCrossRegion: false },
        { brandId: czBrand.id, codeId: heroId, code: 'CZ-WC-B2401-0007', at: hoursAgo(78), province: '四川', city: '成都', source: 'demo', result: 'ACTIVE', isCrossRegion: true, riskFlags: ['CROSS_REGION'] },
        { brandId: czBrand.id, codeId: heroId, code: 'CZ-WC-B2401-0007', at: hoursAgo(18), province: '上海', city: '上海', source: 'demo', result: 'ACTIVE', isCrossRegion: false },
        { brandId: czBrand.id, codeId: heroId, code: 'CZ-WC-B2401-0007', at: hoursAgo(4), province: '上海', city: '上海', source: 'demo', result: 'ACTIVE', isCrossRegion: false },
      ],
    });
  }

  // Appeals
  await prisma.appeal.createMany({
    data: [
      {
        brandId: czBrand.id,
        code: 'CZ-KN-B2403-0011',
        type: '疑似假货',
        contact: '138****6621',
        message: '在非授权店铺购买，扫码提示已冻结，希望核实货源。',
        status: AppealStatus.PENDING,
        createdAt: hoursAgo(30),
      },
      {
        brandId: czBrand.id,
        code: 'CZ-WC-B2401-0023',
        type: '溯源码被涂改',
        contact: '159****0088',
        message: '吊牌上的溯源码有刮擦，申请复核是否为退换货商品。',
        status: AppealStatus.RESOLVED,
        reply: '已核实为退换货作废码，已联系消费者完成处理。',
        resolvedAt: hoursAgo(48),
        createdAt: hoursAgo(96),
      },
    ],
  });

  // Demo Product & Code for Brand 2 (青松校园服饰)
  const qsProduct = await prisma.product.create({
    data: {
      brandId: qsBrand.id,
      name: '秋季纯棉学院风校服套装',
      styleNo: 'QS-UN-2401',
      category: '校服',
      fabric: '85% 精梳棉 · 15% 聚酯纤维',
      lining: '无里布',
      execStandard: 'GB/T 31888-2015',
      safety: 'GB 31701 A/B 类（婴幼儿及儿童纺织品）',
      colors: '学院藏青 / 象牙白',
      sizes: '120 / 130 / 140 / 150 / 160 / 170',
      care: '30℃ 以下机洗；不可氯漂；阴凉处悬挂晾干',
      image: '/assets/stock/shirt.svg',
    },
  });

  const qsBatch = await prisma.batch.create({
    data: {
      brandId: qsBrand.id,
      code: 'B2410',
      productId: qsProduct.id,
      factory: '苏州青松制衣厂',
      factoryCode: 'SZ-QS-01',
      producedAt: new Date('2024-08-15'),
      quantity: 5000,
      authorizedRegions: ['江苏', '上海', '浙江'],
      note: '2024 秋季开学批次，双送检全项合格。',
      processes: {
        create: [
          { stage: '原料入库', at: new Date('2024-07-20'), location: '苏州面料仓', operator: '李明', note: '精梳棉面料入库检测。', sortOrder: 1 },
          { stage: '质检', at: new Date('2024-08-14'), location: '苏州青松质检室', operator: '周芳', note: 'GB/T 31888 校服国标检测合格。', sortOrder: 2 },
          { stage: '包装赋码', at: new Date('2024-08-16'), location: '包装二线', operator: '王强', note: '一衣一码吊牌赋码完成。', sortOrder: 3 },
        ],
      },
    },
  });

  await prisma.traceCode.create({
    data: {
      brandId: qsBrand.id,
      code: 'QS-UN-B2410-0001',
      kind: CodeKind.ITEM,
      status: CodeStatus.ACTIVE,
      productId: qsProduct.id,
      batchId: qsBatch.id,
      activatedAt: daysAgo(20),
    },
  });

  // Sample pending brand application
  await prisma.brandApplication.create({
    data: {
      brandName: '山野机能户外',
      englishName: 'FIELD GEAR',
      desiredSlug: 'fieldgear',
      desiredPrefix: 'FG',
      contactName: '林峰',
      contactPhone: '13900139000',
      contactEmail: 'lin@fieldgear.example',
      intro: '专注三合一冲锋衣与徒步装备，希望接入一物一码防伪与渠道防窜货。',
      status: ApplicationStatus.PENDING,
    },
  });

  console.log('Seed completed!');
  console.log('  Platform Admin: platform / Platform@2024');
  console.log('  Brand Admin (澄织): admin / cz-2024');
  console.log('  Brand Admin (青松): qingsong_admin / qs-2024');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
