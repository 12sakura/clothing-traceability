import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import { UserRole } from '@trace/shared';
import { apiFetch, selectScope, storedScope, clearTokens, getAccessToken, getRefreshToken, setTokens } from '@/api/client';

export interface Workspace {
  role: UserRole;
  brand: NonNullable<SessionUser['brand']>;
  dealer: SessionUser['dealer'];
}

export interface SessionUser {
  spaces: Workspace[];
  delegated?: boolean;
  id: string;
  username: string;
  displayName: string;
  email?: string | null;
  phone?: string | null;
  role: UserRole;
  brandId: string | null;
  dealerId: string | null;
  brand?: {
    id: string;
    slug: string;
    name: string;
    englishName?: string | null;
    codePrefix: string;
    isSelfOperated?: boolean;
    theme: string;
    logoUrl?: string | null;
  } | null;
  dealer?: { id: string; name: string } | null;
}

export const useAuthStore = defineStore('auth', () => {
  const identity = ref<SessionUser | null>(null);
  const current = ref('');
  const spaces = computed(() => identity.value?.spaces ?? []);
  const space = computed(() => spaces.value.find(w => w.brand.id === current.value));
  const user = computed(() => {
    const account = identity.value;
    const w = space.value;
    if (!account || !w) return account;
    return { ...account, brand: w.brand, brandId: w.brand.id, role: w.role, dealer: w.dealer,
      dealerId: w.dealer?.id ?? null, delegated: account.role === UserRole.PLATFORM_ADMIN && !w.brand.isSelfOperated };
  });
  const ready = ref(false);

  const isAuthed = computed(() => !!user.value);
  const isPlatform = computed(
    () => identity.value?.role === UserRole.PLATFORM_ADMIN || identity.value?.role === UserRole.PLATFORM_OPS,
  );
  const isBrand = computed(() => !!user.value?.brandId);

  const isSuper = computed(() => identity.value?.role === UserRole.PLATFORM_ADMIN);
  const selfBrand = computed(() => spaces.value.find(w => w.brand.isSelfOperated)?.brand);
  const role = computed(() => user.value?.role);
  const canEdit = computed(() => role.value === UserRole.BRAND_ADMIN || role.value === UserRole.BRAND_QA);
  const canCode = computed(() => canEdit.value || role.value === UserRole.BRAND_WAREHOUSE);
  const canOperate = computed(() => canCode.value || role.value === UserRole.DEALER_USER);
  const canResolve = computed(() => canEdit.value || role.value === UserRole.BRAND_SUPPORT);
  const pendingOps = ref(0);
  const switching = ref(false);

  function applyProfile(profile: SessionUser, restore = true, keepPlatform = false) {
    const saved = restore ? storedScope(profile.id) : null;
    const match = profile.spaces.find(w => w.brand.id === saved?.brandId);
    const valid = saved && match && (profile.role === UserRole.PLATFORM_ADMIN && !match.brand.isSelfOperated
      ? !!saved.token : !saved.token);
    const fallback = profile.role === UserRole.PLATFORM_ADMIN
      ? profile.spaces.find(w => w.brand.isSelfOperated)?.brand.id : profile.brandId;
    const scope = keepPlatform && profile.role === UserRole.PLATFORM_ADMIN ? null : valid ? saved : fallback ? { account: profile.id, brandId: fallback } : null;
    selectScope(scope);
    current.value = scope?.brandId ?? '';
    identity.value = profile;
  }

  async function scopeFor(w: Workspace) {
    if (!identity.value) throw new Error('请先登录');
    const account = identity.value.id;
    const brandId = w.brand.id;
    const token = isSuper.value && !w.brand.isSelfOperated
      ? (await apiFetch('/auth/enter/' + brandId, { method: 'POST' })).token : undefined;
    if (account !== identity.value?.id) throw new Error('登录账号已变化');
    return { account, brandId, token };
  }

  async function switchBrand(id: string) {
    if (switching.value || !identity.value) return false;
    if (current.value === id) return true;
    if (pendingOps.value && !confirm('切换品牌会清空待提交的扫码队列，继续吗？')) return false;
    if (isSuper.value && (!id || id === selfBrand.value?.id)) {
      selectScope(id ? { account: identity.value.id, brandId: id } : null);
      current.value = id;
      return true;
    }
    switching.value = true;
    try {
      const profile = await apiFetch<SessionUser>('/auth/me');
      if (profile.id !== identity.value.id) throw new Error('登录账号已变化，请刷新页面');
      const w = profile.spaces.find(s => s.brand.id === id);
      if (!w) throw new Error('该品牌不可用，请刷新授权');
      selectScope(await scopeFor(w));
      current.value = id;
      identity.value = profile;
      return true;
    } finally { switching.value = false; }
  }

  async function init() {
    if (ready.value) return;
    if (!getAccessToken()) {
      ready.value = true;
      return;
    }
    try {
      applyProfile(await apiFetch<SessionUser>('/auth/me'));
    } catch {
      clearTokens();
      identity.value = null;
      current.value = '';
    } finally {
      ready.value = true;
    }
  }

  async function login(username: string, password: string) {
    const res = await apiFetch<{ accessToken: string; refreshToken: string; user: SessionUser }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
      skipAuth: true,
    });
    setTokens(res.accessToken, res.refreshToken);
    applyProfile(res.user, false);
    ready.value = true;
    return res.user;
  }

  async function logout() {
    const rt = getRefreshToken();
    try {
      await apiFetch('/auth/logout', { method: 'POST', body: JSON.stringify({ refreshToken: rt }) });
    } catch {
      // ignore
    }
    clearTokens();
    identity.value = null;
    current.value = '';
  }

  async function refreshProfile() {
    if (!getAccessToken()) return;
    applyProfile(await apiFetch<SessionUser>('/auth/me'), true, !current.value);
  }

  return { user, selfBrand, current, spaces, isSuper, switchBrand, switching, pendingOps, canEdit, canCode, canResolve, canOperate, ready, isAuthed, isPlatform, isBrand, init, login, logout, refreshProfile };
});
