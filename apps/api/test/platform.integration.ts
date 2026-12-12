import 'reflect-metadata';
import { strict as assert } from 'node:assert';
import { randomBytes } from 'node:crypto';
import { Global, Module, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { AuditService } from '../src/common/audit/audit.service';
import { hashPassword } from '../src/common/auth/brand-accounts';
import { PlatformModule } from '../src/modules/platform/platform.module';
import { AdminModule } from '../src/modules/admin/admin.module';
import { AuthModule } from '../src/modules/auth/auth.module';
import { PublicModule } from '../src/modules/public/public.module';
import { GeoService } from '../src/common/geo/geo.service';
import { OpenModule } from '../src/modules/open/open.module';

const db = new PrismaService();
const rollback = new Error('roll back fixtures');
const key = randomBytes(6).toString('hex');
const password = randomBytes(14).toString('hex');

async function run() {
  await db.$transaction(async tx => {
    // Nested account operations share the outer rollback boundary.
    const scoped = new Proxy(tx, {
      get(target, prop) {
        if (prop === 'onModuleInit' || prop === 'onModuleDestroy') return undefined;
        if (prop === '$transaction') return (work: any) =>
          typeof work === 'function' ? work(tx) : Promise.all(work);
        return Reflect.get(target, prop);
      },
    });
    @Global()
    @Module({
      providers: [{ provide: PrismaService, useValue: scoped }, GeoService, AuditService],
      exports: [PrismaService, GeoService, AuditService],
    })
    class TestDatabase {}
    @Module({ imports: [ConfigModule.forRoot({ isGlobal: true }), TestDatabase, AuthModule, PlatformModule, AdminModule, OpenModule, PublicModule] })
    class TestApp {}
    const app = await NestFactory.create(TestApp, { logger: ['error'], abortOnError: false });
    app.useGlobalPipes(new ValidationPipe({ transform: true }));
    await app.listen(0, '127.0.0.1');
    const url = await app.getUrl();
    async function request(path: string, token = '', body?: object, expected?: number, scope?: string, verb?: string) {
      const method = verb ?? (!body ? 'GET' : /^\/(platform|admin)\/(brands|users)\//.test(path) ? 'PATCH' : 'POST');
      const res = await fetch(url + path, { method, headers: { 'Content-Type': 'application/json',
        ...(scope ? { 'X-Brand-Id': scope } : {}), Authorization: 'Bearer ' + token }, body: JSON.stringify(body) });
      assert.equal(res.status, expected ?? (method === 'POST' ? 201 : 200), method + ' ' + path + ' returned ' + res.status);
      return res.json() as Promise<any>;
    }
    try {
      await tx.user.create({ data: { username: key, passwordHash: await hashPassword(password),
        role: 'PLATFORM_ADMIN', displayName: key } });
      const login = (username: string, expected = 201) => request('/auth/login', '', { username, password }, expected);
      const root = (await login(key)).accessToken;
      const brands = [];
      for (const suffix of ['a', 'b']) {
        const name = key + suffix;
        const result = await request('/platform/brands', root, { name, slug: name, codePrefix: name,
          adminUsername: name, adminPassword: password });
        assert.equal(result.initialAdmin.password, undefined);
        brands.push(result.brand.id);
      }
      const owner = (await login(key + 'a')).accessToken;
      const b = brands[1];
      const session = await login(key + 'b');
      const userId = session.user.id;
      await tx.brandMembership.create({ data: { userId, brandId: brands[0], role: 'BRAND_ADMIN' } });
      assert.equal((await request('/auth/me', session.accessToken)).spaces.length, 1);
      await request('/admin/products', session.accessToken, undefined, 403, brands[0]);
      await request('/auth/enter/' + b, owner, {}, 403);
      await request('/platform/users', root, {}, 404);
      await request('/admin/users', owner, {}, 404);
      await request('/platform/users/' + userId + '/brands/' + brands[0], root, {}, 404);
      for (const role of ['BRAND_WAREHOUSE', 'BRAND_ADMIN'] as const) {
        const username = key + role;
        await tx.user.create({ data: { username, role, brandId: b, passwordHash: await hashPassword(password),
          createdAt: new Date(Date.now() + 60000), displayName: username } });
        await login(username, 403);
      }
      const row = (await request('/platform/brands', root)).find((r: any) => r.id === b);
      assert.equal(row.adminUsername, key + 'b');
      assert.equal(row.users, undefined);
      const application = await request('/public/brand-applications', '', { brandName: key, desiredSlug: key + 'c',
        desiredPrefix: 'X' + key.slice(0, 4).toUpperCase(), contactName: key, contactPhone: '13900139000' });
      await request('/platform/applications/' + application.id + '/review', root, {
        approve: true, adminUsername: key + 'c', adminPassword: password });
      const approved = await login(key + 'c');
      assert.equal(await tx.user.count({ where: { brandId: approved.user.brandId } }), 1);
      const product = { name: key, styleNo: key, category: 'test', fabric: 'cotton' };
      await request('/admin/products', root, product, 403);
      const own = await tx.brand.create({ data: {
        slug: key + 'own', name: 'Test ' + key, codePrefix: key.slice(0, 7).toUpperCase(),
        isSelfOperated: true, quotaCodes: 1, unlimitedCodes: true,
      } });
      const ownId = own.id;
      const ownPath = '/platform/brands/' + ownId;
      await request('/platform/brands/' + b, root, { unlimitedCodes: true }, 400);
      await request('/admin/products', root, product, 403, b);
      await request('/admin/products', owner, product, 403, ownId);
      const item = await request('/admin/products', root, product, 201, ownId);
      assert.equal(item.brandId, ownId);
      const batch = await request('/admin/batches', root, { code: 'B001', productId: item.id, factory: 'Test', quantity: 2 }, 201, ownId);
      const jobInput = { batchId: batch.id, quantity: 1, kind: 'ITEM', withPin: false };
      const firstJob = await request('/admin/code-jobs', root, jobInput, 201, ownId);
      const job = await request('/admin/code-jobs', root, jobInput, 201, ownId);
      const value = job.previewSamples[0].code;
      assert.equal(job.job.brandId, ownId);
      assert.equal(job.job.createdById, (await request('/auth/me', root)).id);
      assert.equal((await request('/public/verify/' + value)).status, 'UNACTIVATED');
      const activated = await request('/admin/codes/batch-status', root, { jobId: job.job.id, status: 'ACTIVE' }, 201, ownId);
      assert.equal(activated.updatedCount, 1);
      const verified = await request('/public/verify/' + value);
      assert.equal(verified.status, 'ACTIVE');
      assert.equal(verified.brand.id, ownId);
      assert.equal((await request('/public/verify/' + firstJob.previewSamples[0].code)).status, 'UNACTIVATED');
      const list = await request('/platform/codes?brandId=' + ownId + '&q=' + value, root);
      assert.equal(list.total, 1);
      assert.equal(list.items[0].brand.isSelfOperated, true);
      assert.equal(list.items[0].verifyPinHash, undefined);
      await request('/platform/codes', owner, undefined, 403);
      await request(ownPath, root, { codePrefix: 'NEXT' }, 400);
      await request(ownPath, root, { unlimitedCodes: false });
      await request('/admin/code-jobs', root, jobInput, 400, ownId);
      await request(ownPath, root, { status: 'SUSPENDED' });
      await request('/admin/products', root, product, 403, ownId);
      const created = await request('/admin/products', session.accessToken, product, 201, b);
      assert.equal(created.brandId, b);
      assert.equal((await request('/admin/products', owner)).length, 0);
      assert.equal((await request('/platform/overview', root)).find((r: any) => r.id === b).totals.products, 1);
      const path = '/platform/brands/' + b + '/password';
      const reset = { username: key + 'b', password: password + '2' };
      await request(path, owner, reset, 403);
      await request(ownPath + '/password', root, reset, 400);
      await request(path, root, { ...reset, username: key + 'a' }, 400);
      await request(path, root, { ...reset, password: 'short' }, 400);
      await request(path, root, reset);
      await request('/auth/me', session.accessToken, undefined, 401);
      await request('/auth/refresh', '', { refreshToken: session.refreshToken }, 401);
      await login(key + 'b', 401);
      await request('/auth/login', '', reset);
      assert.equal(await tx.auditLog.count({ where: { brandId: b, action: 'RESET_BRAND_PASSWORD' } }), 1);
      const { token } = await request('/auth/enter/' + brands[0], root, {});
      assert.equal((await request('/auth/me', token)).brandId, brands[0]);
      await request('/admin/users', token, undefined, 404);
      await request('/admin/products', token, undefined, 403, b);
      await request('/platform/brands', token, undefined, 403);
      const brandPath = '/platform/brands/' + brands[0];
      await request(brandPath, root, { expiresAt: '2020-01-01T00:00:00Z' });
      await request('/auth/me', token, undefined, 401);
      await request('/auth/me', owner, undefined, 401);
      await login(key + 'a', 403);
      await request(brandPath, root, { expiresAt: null });
      await login(key + 'a');
      assert.equal(await tx.auditLog.count({ where: { brandId: brands[0], action: 'ENTER_BRAND' } }), 1);
    } finally { await app.close(); }
    throw rollback;
  }, { timeout: 30000 }).catch(e => { if (e !== rollback) throw e; });
  assert.equal(await db.user.count({ where: { username: key } }), 0);
  console.log('Platform account integration passed. Fixtures rolled back.');
}

run().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => db.$disconnect());
