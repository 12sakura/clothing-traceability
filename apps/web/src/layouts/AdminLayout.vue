<script setup lang="ts">
import { ref, computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ROLE_LABELS, UserRole } from '@trace/shared';
import { useAuthStore } from '@/stores/auth';
import AppIcon from '@/components/AppIcon.vue';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const sidebarOpen = ref(false);

const navItems = computed(() => {
  const role = auth.user?.role;
  const all = [
    { path: '/admin/dashboard', label: '工作台', icon: 'chart' },
    { path: '/admin/products', label: '产品档案', icon: 'tag' },
    { path: '/admin/batches', label: '生产批次', icon: 'factory' },
    { path: '/admin/codes', label: '溯源码', icon: 'qr' },
    { path: '/admin/scans', label: '扫码与流向', icon: 'scan' },
    { path: '/admin/dealers', label: '经销商', icon: 'users' },
    { path: '/admin/reports', label: '检测报告', icon: 'file' },
    { path: '/admin/appeals', label: '申诉处理', icon: 'message' },
    { path: '/admin/settings', label: '品牌与设置', icon: 'settings' },
  ];
  if (role === UserRole.DEALER_USER) {
    return all.filter((x) => ['/admin/dashboard', '/admin/codes', '/admin/scans'].includes(x.path));
  }
  return all;
});

const currentLabel = computed(() => navItems.value.find((i) => route.path.startsWith(i.path))?.label || '工作台');

function go(path: string) {
  sidebarOpen.value = false;
  router.push(path);
}

async function logout() {
  await auth.logout();
  router.replace('/login');
}
</script>

<template>
  <div class="admin">
    <aside class="sidebar" :class="{ 'is-open': sidebarOpen }">
      <div class="sidebar-brand">
        <span class="seal">{{ (auth.user?.brand?.name || '牌').slice(0, 1) }}</span>
        <span class="brand-text">
          <span class="brand-name">{{ auth.user?.brand?.name || '品牌后台' }}</span>
          <span class="brand-sub">前缀 {{ auth.user?.brand?.codePrefix || '—' }}</span>
        </span>
      </div>
      <nav class="sidebar-nav" aria-label="品牌后台导航">
        <button
          v-for="item in navItems"
          :key="item.path"
          type="button"
          class="side-nav-item"
          :class="{ 'is-active': route.path.startsWith(item.path) }"
          @click="go(item.path)"
        >
          <AppIcon :name="item.icon" />
          <span>{{ item.label }}</span>
        </button>
        <button type="button" class="side-nav-item" @click="go('/ops')">
          <AppIcon name="truck" />
          <span>手机扫码出入库</span>
        </button>
      </nav>
      <div class="sidebar-foot">
        <div class="sidebar-user">
          <strong>{{ auth.user?.displayName }}</strong>
          <span>{{ auth.user?.role ? ROLE_LABELS[auth.user.role] : '' }}</span>
        </div>
        <button class="btn btn-icon" type="button" title="退出登录" aria-label="退出登录" @click="logout">
          <AppIcon name="logout" />
        </button>
      </div>
    </aside>

    <button v-if="sidebarOpen" type="button" class="side-scrim" aria-label="关闭菜单" @click="sidebarOpen = false" />

    <div class="admin-main">
      <header class="admin-top">
        <button type="button" class="btn btn-icon menu-toggle" aria-label="打开菜单" @click="sidebarOpen = true">
          <AppIcon name="menu" />
        </button>
        <div>
          <div class="page-title">{{ currentLabel }}</div>
          <div class="crumb">{{ auth.user?.brand?.name }} · 溯源管理后台</div>
        </div>
        <div class="top-actions">
          <router-link
            v-if="auth.user?.brand?.slug"
            :to="`/b/${auth.user.brand.slug}`"
            class="btn btn-secondary btn-sm"
          >
            <AppIcon name="eye" />品牌主页
          </router-link>
          <button class="btn btn-icon" type="button" aria-label="退出登录" @click="logout">
            <AppIcon name="logout" />
          </button>
        </div>
      </header>

      <div class="admin-body">
        <router-view />
      </div>
    </div>

    <!-- Mobile Bottom Tab Bar -->
    <nav class="admin-bottom-nav" aria-label="移动端底部导航">
      <button type="button" class="admin-bottom-item" :class="{ 'is-active': route.path.startsWith('/admin/dashboard') }" @click="go('/admin/dashboard')">
        <AppIcon name="chart" /><span>工作台</span>
      </button>
      <button type="button" class="admin-bottom-item" :class="{ 'is-active': route.path.startsWith('/admin/codes') }" @click="go('/admin/codes')">
        <AppIcon name="qr" /><span>溯源码</span>
      </button>
      <button type="button" class="admin-bottom-item" @click="go('/ops')">
        <AppIcon name="scan" /><span>扫码作业</span>
      </button>
      <button type="button" class="admin-bottom-item" :class="{ 'is-active': route.path.startsWith('/admin/appeals') }" @click="go('/admin/appeals')">
        <AppIcon name="message" /><span>申诉</span>
      </button>
      <button type="button" class="admin-bottom-item" @click="sidebarOpen = true">
        <AppIcon name="menu" /><span>更多</span>
      </button>
    </nav>
  </div>
</template>
