import { createRouter, createWebHistory } from 'vue-router';
import { useAuthStore } from '@/stores/auth';

const router = createRouter({
  history: createWebHistory(),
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
      path: '/ops',
      name: 'ops',
      meta: { requiresAuth: true, requiresBrand: true },
      component: () => import('@/views/ops/OpsScanView.vue'),
    },

    {
      path: '/admin',
      meta: { requiresAuth: true, requiresBrand: true },
      component: () => import('@/layouts/AdminLayout.vue'),
      redirect: '/admin/dashboard',
      children: [
        { path: 'dashboard', component: () => import('@/views/admin/DashboardView.vue') },
        { path: 'products', component: () => import('@/views/admin/ProductsView.vue') },
        { path: 'batches', component: () => import('@/views/admin/BatchesView.vue') },
        { path: 'codes', component: () => import('@/views/admin/CodesView.vue') },
        { path: 'scans', component: () => import('@/views/admin/ScansView.vue') },
        { path: 'dealers', component: () => import('@/views/admin/DealersView.vue') },
        { path: 'reports', component: () => import('@/views/admin/ReportsView.vue') },
        { path: 'appeals', component: () => import('@/views/admin/AppealsView.vue') },
        { path: 'settings', component: () => import('@/views/admin/SettingsView.vue') },
      ],
    },

    {
      path: '/platform',
      meta: { requiresAuth: true, requiresPlatform: true },
      component: () => import('@/layouts/PlatformLayout.vue'),
      redirect: '/platform/dashboard',
      children: [
        { path: 'dashboard', component: () => import('@/views/platform/PlatformDashboardView.vue') },
        { path: 'brands', component: () => import('@/views/platform/PlatformBrandsView.vue') },
        { path: 'applications', component: () => import('@/views/platform/PlatformApplicationsView.vue') },
        { path: 'settings', component: () => import('@/views/platform/PlatformSettingsView.vue') },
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
  if (to.meta.requiresPlatform && !auth.isPlatform) {
    return auth.isBrand ? '/admin' : '/login';
  }
  if (to.meta.requiresBrand && !auth.isBrand) {
    return auth.isPlatform ? '/platform' : '/login';
  }
  return true;
});

export default router;
