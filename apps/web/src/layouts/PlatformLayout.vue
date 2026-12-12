<script setup lang="ts">
import { ref, computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuthStore } from '@/stores/auth';
import AppIcon from '@/components/AppIcon.vue';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const sidebarOpen = ref(false);

const navItems = [
  { path: '/platform/dashboard', label: '平台看板', icon: 'chart' },
  { path: '/platform/brands', label: '入驻品牌', icon: 'tag' },
  { path: '/platform/applications', label: '入驻审核', icon: 'check' },
  { path: '/platform/settings', label: '套餐与平台设置', icon: 'settings' },
];

const currentLabel = computed(() => navItems.find((i) => route.path.startsWith(i.path))?.label || '平台看板');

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
        <span class="seal">平</span>
        <span class="brand-text">
          <span class="brand-name">平台运营中心</span>
          <span class="brand-sub">Multi-Brand SaaS</span>
        </span>
      </div>
      <nav class="sidebar-nav" aria-label="平台后台导航">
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
      </nav>
      <div class="sidebar-foot">
        <div class="sidebar-user">
          <strong>{{ auth.user?.displayName }}</strong>
          <span>平台管理员</span>
        </div>
        <button class="btn btn-icon" type="button" aria-label="退出登录" @click="logout">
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
          <div class="crumb">衣迹服装溯源平台 · 多品牌运营后台</div>
        </div>
        <div class="top-actions">
          <router-link to="/" class="btn btn-secondary btn-sm"><AppIcon name="eye" />平台首页</router-link>
          <button class="btn btn-icon" type="button" aria-label="退出登录" @click="logout"><AppIcon name="logout" /></button>
        </div>
      </header>

      <div class="admin-body">
        <router-view />
      </div>
    </div>

    <nav class="admin-bottom-nav" :style="{ gridTemplateColumns: 'repeat(' + navItems.length + ', minmax(0, 1fr))' }">
      <button v-for="item in navItems" :key="item.path" type="button" class="admin-bottom-item" :class="{ 'is-active': route.path.startsWith(item.path) }" @click="go(item.path)">
        <AppIcon :name="item.icon" /><span>{{ item.label.slice(0, 4) }}</span>
      </button>
    </nav>
  </div>
</template>
