import { PrismaClient } from '@prisma/client';

// Never claim an existing tenant, even if its slug or prefix matches our default.
export async function ensureSelfBrand(db: PrismaClient) {
  return db.$transaction(async tx => {
    const current = await tx.brand.findFirst({ where: { isSelfOperated: true }, orderBy: { createdAt: 'asc' } });
    if (current) return current;
    const taken = await tx.brand.findMany({ select: { slug: true, codePrefix: true } });
    const choose = (prefix: string, field: 'slug' | 'codePrefix') => {
      const used = new Set(taken.map(row => row[field]));
      let value = prefix;
      for (let n = 2; used.has(value); n++) value = prefix + n;
      return value;
    };
    const brand = await tx.brand.create({ data: {
      name: '衣迹自营', slug: choose('yiji', 'slug'), codePrefix: choose('YJ', 'codePrefix'),
      isSelfOperated: true, unlimitedCodes: true,
    } });
    await tx.auditLog.create({ data: {
      action: 'CREATE_SELF_BRAND', brandId: brand.id, entity: 'Brand', entityId: brand.id,
    } });
    return brand;
  }, { isolationLevel: 'Serializable' });
}

if (require.main === module) {
  const db = new PrismaClient();
  ensureSelfBrand(db).then(b => console.log('Self-operated brand:', b.name, b.slug, b.codePrefix))
    .catch(e => { console.error(e); process.exitCode = 1; })
    .finally(() => db.$disconnect());
}
