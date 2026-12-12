import { allowed, home } from './workspace';
import { createRouter, createWebHistory, createMemoryHistory } from 'vue-router';
import { useAuthStore } from '@/stores/auth';

const router = createRouter({
  history: import.meta.env.SSR ? createMemoryHistory() : createWebHistory(),
  scrollBehavior() {
    return { top: 0 };
  },
  routes: [
    { path: '/', name: 'home', component: () => import('@/views/consumer/HomeView.vue') },
    { path: '/b/:slug', name: 'brand-home', component: () => import('@/views/consumer/BrandHomeView.vue') },
    { path: '/t/:code', name: 'verify', component: () => import('@/views/consumer/VerifyResultView.vue') },
    { path: '/apply', name: 'apply', component: () => import('@/views/consumer/ApplyBrandView.vue') },
    { path: '/login', name: 'login', component: () => import('@/views/auth/LoginView.vue') },

    {
      path: '/admin',
      meta: { requiresAuth: true },
      component: () => import('@/layouts/AdminLayout.vue'),
      redirect: '/admin/dashboard',
      children: [
        { path: '/ops', name: 'ops', component: () => import('@/views/ops/OpsScanView.vue') },
        { path: 'store', component: () => import('@/views/admin/StoreView.vue') },
        { path: 'logistics', component: () => import('@/views/admin/ScansView.vue') },
        { path: 'risks', component: () => import('@/views/admin/ScansView.vue') },
        { path: 'dashboard', component: () => import('@/views/admin/DashboardView.vue') },
        { path: 'products', component: () => import('@/views/admin/ProductsView.vue') },
        { path: 'batches', component: () => import('@/views/admin/BatchesView.vue') },
        { path: 'codes', component: () => import('@/views/admin/CodesView.vue') },
        { path: 'scans', component: () => import('@/views/admin/ScansView.vue') },
        { path: 'dealers', component: () => import('@/views/admin/DealersView.vue') },
        { path: 'reports', component: () => import('@/views/admin/ReportsView.vue') },
        { path: 'appeals', component: () => import('@/views/admin/AppealsView.vue') },
        { path: 'settings', component: () => import('@/views/admin/SettingsView.vue') },
        { path: '/platform', redirect: '/platform/dashboard' },
        { path: '/platform/dashboard', component: () => import('@/views/platform/PlatformDashboardView.vue') },
        { path: '/platform/brands', component: () => import('@/views/platform/PlatformBrandsView.vue') },
        { path: '/platform/users', redirect: '/platform/brands' },
        { path: '/platform/applications', component: () => import('@/views/platform/PlatformApplicationsView.vue') },
        { path: '/platform/settings', component: () => import('@/views/platform/PlatformSettingsView.vue') },
      ],
    },

    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
});

router.beforeEach(async (to) => {
  const auth = useAuthStore();
  if (!auth.ready) await auth.init();

  if (to.meta.requiresAuth && !auth.isAuthed) {
    return { path: '/login', query: { redirect: to.fullPath } };
  }
  if (to.meta.requiresAuth) {
    if (!allowed(auth, to.path)) return home(auth);
  }
  return true;
});

// Commit the new business scope only after leave guards and lazy route imports succeed.
router.beforeResolve(async to => {
  const auth = useAuthStore();
  if (!to.meta.requiresAuth || !auth.isSuper) return;
  if (to.path.startsWith('/platform/')) {
    if (auth.current && !await auth.switchBrand('')) return false;
  } else if (!auth.current) {
    if (!auth.selfBrand) return '/platform/dashboard';
    if (!await auth.switchBrand(auth.selfBrand.id)) return false;
  }
});

export default router;
