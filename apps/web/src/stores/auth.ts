import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import { UserRole } from '@trace/shared';
import { apiFetch, clearTokens, getAccessToken, getRefreshToken, setTokens } from '@/api/client';

export interface SessionUser {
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
    theme: string;
    logoUrl?: string | null;
  } | null;
  dealer?: { id: string; name: string } | null;
}

export const useAuthStore = defineStore('auth', () => {
  const user = ref<SessionUser | null>(null);
  const ready = ref(false);

  const isAuthed = computed(() => !!user.value);
  const isPlatform = computed(
    () => user.value?.role === UserRole.PLATFORM_ADMIN || user.value?.role === UserRole.PLATFORM_OPS,
  );
  const isBrand = computed(() => !!user.value?.brandId);

  async function init() {
    if (ready.value) return;
    if (!getAccessToken()) {
      ready.value = true;
      return;
    }
    try {
      user.value = await apiFetch<SessionUser>('/auth/me');
    } catch {
      clearTokens();
      user.value = null;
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
    user.value = res.user;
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
    user.value = null;
  }

  async function refreshProfile() {
    if (!getAccessToken()) return;
    user.value = await apiFetch<SessionUser>('/auth/me');
  }

  return { user, ready, isAuthed, isPlatform, isBrand, init, login, logout, refreshProfile };
});
