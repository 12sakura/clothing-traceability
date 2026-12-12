import type { useAuthStore } from '@/stores/auth';

type Auth = ReturnType<typeof useAuthStore>;
export function workspaceMenu(auth: Auth) {
  const business = auth.isBrand || !!auth.selfBrand;
  const delegated = auth.user?.delegated;
  const groups = [
    { label: delegated ? '代管业务' : auth.isSuper ? '自营业务' : '品牌业务', items: [
      { path: '/admin/dashboard', label: delegated ? '代管工作台' : auth.isSuper ? '自营工作台' : '品牌工作台', icon: 'chart', show: business },
      { path: '/admin/products', label: '产品档案', icon: 'tag', show: business },
      { path: '/admin/batches', label: '生产批次与工序', icon: 'factory', show: business },
      { path: '/admin/reports', label: '检测报告', icon: 'file', show: business },
      { path: '/admin/codes', label: '溯源码', icon: 'qr', show: business },
      { path: '/admin/scans', label: '消费者扫码记录', icon: 'scan', show: business },
      { path: '/admin/appeals', label: '申诉处理', icon: 'message', show: business },
      { path: '/admin/settings', label: '品牌设置', icon: 'settings', show: business },
    ] },
    { label: '仓储与渠道', collapsible: true, items: [
      { path: '/ops', label: '扫码作业', icon: 'scan', show: business },
      { path: '/admin/logistics', label: '出入库记录', icon: 'truck', show: business },
      { path: '/admin/dealers', label: '经销商', icon: 'users', show: business },
      { path: '/admin/risks', label: '防窜货预警', icon: 'alert', show: business },
    ] },
    { label: '平台管理', items: [
      { path: '/platform/dashboard', label: '全平台概览', icon: 'chart', show: auth.isPlatform },
      { path: '/platform/brands', label: '品牌管理', icon: 'tag', show: auth.isPlatform },
      { path: '/platform/applications', label: '入驻审核', icon: 'check', show: auth.isPlatform },
      { path: '/platform/settings', label: '套餐与平台设置', icon: 'settings', show: auth.isPlatform },
    ] },
  ];
  return groups.map(g => ({ ...g, items: g.items.filter(i => i.show) })).filter(g => g.items.length);
}

export function home(auth: Auth) {
  return auth.current || auth.selfBrand ? '/admin/dashboard' : '/platform/dashboard';
}

export function allowed(auth: Auth, path: string) {
  return workspaceMenu(auth).some(g => g.items.some(i => i.path === path));
}
