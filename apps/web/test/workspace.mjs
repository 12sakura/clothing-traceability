// Run from apps/web with Node. Exercise the real router, Pinia and Vue templates without a browser.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { createSSRApp } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { createPinia } from 'pinia';

function storage() {
  const data = new Map();
  return { getItem: key => data.get(key) ?? null, setItem: (key, v) => data.set(key, v), removeItem: key => data.delete(key) };
}
globalThis.localStorage = storage();
globalThis.sessionStorage = storage();
const server = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', optimizeDeps: { noDiscovery: true } });
try {
  const { default: router } = await server.ssrLoadModule('/src/router/index.ts');
  const { default: App } = await server.ssrLoadModule('/src/App.vue');
  const { useAuthStore } = await server.ssrLoadModule('/src/stores/auth.ts');
  const { apiFetch } = await server.ssrLoadModule('/src/api/client.ts');
  const pinia = createPinia();
  const auth = useAuthStore(pinia);
  const spaces = ['BRAND_VIEWER', 'BRAND_QA', 'DEALER_USER'].map((role, i) => ({
    role, brand: { id: String(i), name: 'TestBrand' + i, slug: 'test' + i, codePrefix: 'T' + i },
    dealer: i === 2 ? { id: 'd', name: 'TestShop' } : null,
  }));
  let account = { id: 'root', role: 'PLATFORM_ADMIN', brandId: null, spaces: spaces.slice(0, 2).map(w => ({ ...w, role: 'BRAND_ADMIN' })) };
  account.spaces.push({ brand: { id: 'own', name: '测试自营', slug: 'own', codePrefix: 'TEST', isSelfOperated: true },
    role: 'BRAND_ADMIN', dealer: null });
  let last;
  globalThis.fetch = async (path, options) => {
    last = options.headers;
    const data = path === '/api/auth/login' ? { user: account, accessToken: 'base', refreshToken: 'refresh' }
      : path === '/api/auth/me' ? account : path.startsWith('/api/auth/enter/') ? { token: 'scope' + path.at(-1) } : {};
    return Response.json(data);
  };
  async function page(path) {
    await router.push(path);
    const app = createSSRApp(App);
    app.use(pinia);
    app.use(router);
    return renderToString(app);
  }
  await auth.login('root', 'test');
  const { home } = await server.ssrLoadModule('/src/router/workspace.ts');
  assert.equal(home(auth), '/admin/dashboard');
  assert.equal(auth.current, 'own');
  const dashboard = await page(home(auth));
  assert.match(dashboard, /自营工作台/);
  assert.match(dashboard, /平台管理/);
  assert.match(dashboard, /aria-expanded="false" aria-controls="warehouse-links"/);
  assert.match(dashboard, /消费者扫码记录[\s\S]*仓储与渠道[\s\S]*扫码作业[\s\S]*出入库记录[\s\S]*经销商[\s\S]*防窜货预警[\s\S]*全平台概览/);
  const bottom = dashboard.split('aria-label="常用操作"')[1];
  assert.match(bottom, /产品档案[\s\S]*溯源码[\s\S]*扫码记录/);
  assert.doesNotMatch(bottom, /扫码作业/);
  for (const path of ['/ops', '/admin/logistics', '/admin/dealers', '/admin/risks']) {
    assert.match(await page(path), /aria-expanded="true" aria-controls="warehouse-links"/);
  }
  assert.match(await page('/admin/scans'), /aria-expanded="false" aria-controls="warehouse-links"/);
  assert.match(dashboard, /测试自营/);
  assert.match(dashboard, /批量赋码/);
  assert.match(await page('/admin/batches'), /新增批次/);
  assert.match(await page('/admin/codes'), /溯源码与码包/);
  assert.equal(auth.selfBrand.id, 'own');
  // Capture Vue setup bindings while rendering to exercise the form transitions in memory.
  const { default: QuickCreate } = await server.ssrLoadModule('/src/views/platform/QuickCreate.vue');
  let flow;
  const quick = createSSRApp({ ...QuickCreate, setup(props, ctx) {
    flow = QuickCreate.setup(props, ctx);
    return flow;
  } });
  quick.use(pinia);
  await renderToString(quick);
  const baseFetch = globalThis.fetch;
  const product = { id: 'product', name: 'coat' };
  const batch = { id: 'batch', code: 'B001', product, quantity: 1 };
  const calls = [];
  globalThis.fetch = async (path, options) => {
    if (!path.startsWith('/api/admin/')) return baseFetch(path, options);
    calls.push([path, options.headers['X-Brand-Id'], options.headers.Authorization]);
    if (path.endsWith('/products')) return Response.json(options.body ? product : [product]);
    if (path.endsWith('/batches')) return Response.json(options.body ? batch : [batch]);
    if (path.endsWith('/code-jobs')) return Response.json({ job: { id: 'job', createdCount: 1 }, previewSamples: [] });
    if (path.endsWith('/batch-status')) {
      assert.deepEqual(JSON.parse(options.body), { jobId: 'job', status: 'ACTIVE' });
      return Response.json({ updatedCount: 1 });
    }
    throw Error(path);
  };
  await flow.start('products');
  assert.equal(flow.brandId.value, 'own');
  await flow.submit();
  assert.equal(flow.form.value.productId, product.id);
  await flow.submit();
  assert.equal(flow.form.value.batchId, batch.id);
  await flow.submit();
  await flow.finish('activate');
  assert.equal(flow.activated.value, 1);
  assert.ok(calls.every(([, id, token]) => id === 'own' && token === 'Bearer base'));
  await flow.start('batches');
  assert.deepEqual(calls.at(-1), ['/api/admin/products', 'own', 'Bearer base']);
  globalThis.fetch = baseFetch;
  const platform = await page('/platform/dashboard');
  assert.doesNotMatch(platform, /批量赋码|新增产品/);
  assert.equal(auth.current, '');
  await auth.refreshProfile();
  assert.equal(auth.current, '');
  assert.match(await page('/admin/products'), /测试自营/);
  assert.equal(auth.current, 'own');
  assert.equal(auth.user.delegated, false);
  await apiFetch('/admin/code-jobs');
  assert.equal(last.Authorization, 'Bearer base');
  assert.equal(last['X-Brand-Id'], 'own');
  await auth.refreshProfile();
  assert.equal(auth.current, 'own');
  const brandsPage = await page('/platform/users');
  assert.equal(router.currentRoute.value.path, '/platform/brands');
  assert.match(brandsPage, /登录账号/);
  assert.doesNotMatch(brandsPage, /账号与授权|账号配额/);
  assert.equal(auth.current, '');
  await auth.switchBrand('0');
  const delegated = await page('/admin/dashboard');
  assert.match(delegated, /代管业务/);
  assert.match(await page('/admin/dealers'), /aria-expanded="true" aria-controls="warehouse-links"/);
  assert.match(delegated, /退出代管/);
  assert.doesNotMatch(delegated, /批量赋码|自营工作台/);
  assert.match(await page('/admin/products'), /新增产品/);
  await apiFetch('/admin/products');
  assert.equal(last.Authorization, 'Bearer scope0');
  await page('/platform/brands');
  await auth.switchBrand('1');
  assert.match(await page('/admin/products'), /TestBrand1/);
  await apiFetch('/admin/products');
  assert.equal(last.Authorization, 'Bearer scope1');
  await page('/platform/brands');
  assert.equal(auth.current, '');
  await apiFetch('/platform/brands');
  assert.equal(last.Authorization, 'Bearer base');
  assert.match(await page('/admin/batches'), /测试自营/);
  await apiFetch('/admin/batches');
  assert.equal(last['X-Brand-Id'], 'own');
  assert.equal(last.Authorization, 'Bearer base');
  account = { ...account, spaces: account.spaces.filter(w => !w.brand.isSelfOperated) };
  await auth.login('root', 'test');
  assert.equal(home(auth), '/platform/dashboard');
  assert.match(await page('/admin/products'), /自营品牌暂不可用/);
  assert.equal(auth.current, '');
  account = { id: 'owner', role: 'BRAND_ADMIN', brandId: '0', spaces: [account.spaces[0]] };
  await auth.login('owner', 'test');
  assert.doesNotMatch(await page('/admin/settings'), /团队与角色|新增账号|账号与授权|切换品牌/);
  assert.equal(router.currentRoute.value.path, '/admin/settings');
  assert.match(await page('/admin/products'), /新增产品/);
  await apiFetch('/admin/products');
  assert.equal(last['X-Brand-Id'], '0');
  assert.equal(last.Authorization, 'Bearer base');
  const ops = await page('/ops');
  assert.match(ops, /仓储与渠道[\s\S]*全屏作业/);
  assert.match(ops, /<h1[^>]*>扫码作业<\/h1>/);
  assert.equal(ops.match(/class="panel panel-pad/g)?.length, 4);
  assert.doesNotMatch(ops, /ops-card|#ff8a80|#9aa3ad|#8b939c/);
  await page('/platform/brands');
  assert.equal(router.currentRoute.value.path, '/admin/dashboard');
  console.log('Unified navigation, workspace headers and role rendering passed.');
} finally {
  await server.close();
}
