<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { ROLE_LABELS } from '@trace/shared';
import { useAuthStore } from '@/stores/auth';
import { allowed, home, workspaceMenu } from '@/router/workspace';
import AppIcon from '@/components/AppIcon.vue';

const auth = useAuthStore();
const route = useRoute();
const router = useRouter();
const sidebarOpen = ref(false);
const groups = computed(() => workspaceMenu(auth));
const warehouseActive = computed(() => groups.value.some(g =>
  g.collapsible && g.items.some(item => item.path === route.path)));
const warehouseOpen = ref(warehouseActive.value);
const items = computed(() => groups.value.flatMap(g => g.items));
const title = computed(() => items.value.find(i => i.path === route.path)?.label || '工作台');
const platform = computed(() => route.path.startsWith('/platform/'));
const mobile = computed(() => (platform.value
  ? ['/platform/dashboard', '/platform/brands', '/platform/applications', auth.selfBrand ? '/admin/dashboard' : '/platform/settings']
  : [home(auth), '/admin/products', '/admin/codes', '/admin/scans'])
  .map(path => items.value.find(i => i.path === path)).filter(i => !!i).slice(0, 4));
watch(() => route.path, () => {
  sidebarOpen.value = false;
  warehouseOpen.value = warehouseActive.value;
});

async function logout() {
  await auth.logout();
  router.replace('/login');
}
</script>

<template>
  <div class="admin">
    <aside class="sidebar" :class="{ 'is-open': sidebarOpen }">
      <div class="sidebar-brand">
        <span class="seal">迹</span>
        <span class="brand-text"><span class="brand-name">衣迹 · 管理中心</span><span class="brand-sub">YIJITRACE</span></span>
      </div>
      <nav class="sidebar-nav" aria-label="管理中心">
        <template v-for="group in groups" :key="group.label">
          <button v-if="group.collapsible" class="side-nav-item warehouse-toggle" type="button"
            :aria-expanded="warehouseOpen" aria-controls="warehouse-links"
            :class="{ 'is-active': warehouseActive && !warehouseOpen }" @click="warehouseOpen = !warehouseOpen">
            <AppIcon name="truck" />{{ group.label }}<AppIcon class="caret" name="chevron" />
          </button>
          <div v-else class="section-label">{{ group.label }}</div>
          <div v-show="!group.collapsible || warehouseOpen" class="nav-links"
            :id="group.collapsible ? 'warehouse-links' : undefined">
            <router-link v-for="item in group.items" :key="item.path" :to="item.path"
              class="side-nav-item" active-class="is-active" @click="sidebarOpen = false">
              <AppIcon :name="item.icon" />{{ item.label }}
            </router-link>
          </div>
        </template>
      </nav>
      <div class="sidebar-foot">
        <div class="sidebar-user"><strong>{{ auth.user?.displayName }}</strong>
          <span>{{ auth.isSuper ? '平台超级管理员' : auth.user ? ROLE_LABELS[auth.user.role] : '' }}</span></div>
        <button class="btn btn-icon" aria-label="退出登录" @click="logout"><AppIcon name="logout" /></button>
      </div>
    </aside>
    <button v-if="sidebarOpen" class="side-scrim" aria-label="关闭菜单" @click="sidebarOpen = false" />
    <div class="admin-main">
      <header class="admin-top">
        <button class="btn btn-icon menu-toggle" aria-label="打开菜单" @click="sidebarOpen = true"><AppIcon name="menu" /></button>
        <div class="scope">
          <span v-if="auth.isSuper && !platform" class="pill" :class="auth.user?.delegated ? 'warn' : 'ok'">{{ auth.user?.delegated ? '代管' : '自营' }}</span>
          <strong>{{ platform ? '平台管理' : auth.user?.brand?.name }}</strong>
        </div>
        <div class="context"><div class="page-title">{{ title }}</div>
          <div class="crumb">{{ platform ? '全平台' : auth.user?.delegated ? '代管最长 30 分钟' : auth.isSuper ? '自营业务' : '品牌业务' }}</div>
        </div>
        <div class="top-actions">
          <router-link v-if="auth.user?.delegated && !platform" class="btn btn-secondary btn-sm" to="/platform/brands">退出代管</router-link>
          <router-link v-else-if="platform && auth.selfBrand" class="btn btn-secondary btn-sm" to="/admin/dashboard">自营工作台</router-link>
          <router-link v-else-if="auth.isSuper && !platform" class="btn btn-secondary btn-sm" to="/platform/dashboard">平台管理</router-link>
          <router-link class="btn btn-secondary btn-sm preview" :to="!platform && auth.user?.brand ? '/b/' + auth.user.brand.slug : '/'">
            <AppIcon name="eye" />{{ !platform && auth.current ? '品牌主页' : '消费者首页' }}
          </router-link>
          <button class="btn btn-icon" aria-label="退出登录" @click="logout"><AppIcon name="logout" /></button>
        </div>
      </header>
      <div class="admin-body" v-if="allowed(auth, route.path)">
        <router-view v-if="platform || auth.current" :key="platform ? route.fullPath : route.fullPath + ':' + auth.current" />
      </div>
    </div>
    <nav class="admin-bottom-nav" aria-label="常用操作" :style="{ gridTemplateColumns: 'repeat(' + (mobile.length+1) + ',1fr)' }">
      <router-link v-for="item in mobile" :key="item.path" :to="item.path" class="admin-bottom-item" active-class="is-active">
        <AppIcon :name="item.icon" /><span>{{ item.path === '/admin/scans' ? '扫码记录' : item.label.slice(0,4) }}</span>
      </router-link>
      <button class="admin-bottom-item" @click="sidebarOpen = true"><AppIcon name="menu" />更多</button>
    </nav>
  </div>
</template>

<style scoped>
.nav-links { display:grid;gap:2px }
.warehouse-toggle { margin-top:8px;color:#e1d5c0;font-weight:600 }
.warehouse-toggle .caret { margin-left:auto }
.warehouse-toggle[aria-expanded="true"] .caret { transform:rotate(90deg) }
#warehouse-links { margin-left:20px;border-left:1px solid rgba(255,255,255,.16);padding-left:4px }
.section-label { font-size:11px;letter-spacing:.12em;color:#c4b7a3;padding:15px 14px 5px }
.side-nav-item,.admin-bottom-item { text-decoration:none }
.scope { display:flex;align-items:center;gap:8px;min-width:0;max-width:42vw }
.scope strong { white-space:nowrap;overflow:hidden;text-overflow:ellipsis }
.scope .pill { flex:none }
.top-actions { flex-shrink:0 }
@media(max-width:760px) { .context,.preview { display:none } .admin-top { gap:4px } }
</style>
