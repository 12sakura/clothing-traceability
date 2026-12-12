const SCOPE_KEY = 'trace_brand_session';
export type Scope = { account: string; brandId: string; token?: string };
let active: Scope | null = null;

export function storedScope(account: string): Scope | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(SCOPE_KEY) || 'null');
    return value?.account === account ? value : null;
  } catch { return null; }
}

export function selectScope(next: Scope | null) {
  active = next;
  if (next) sessionStorage.setItem(SCOPE_KEY, JSON.stringify(next));
  else sessionStorage.removeItem(SCOPE_KEY);
}

function businessScope(path: string) {
  return /^\/(?:api\/)?(?:admin|ops)\//.test(path) ? active : null;
}

function endDelegation() {
  selectScope(null);
  location.replace('/platform/dashboard');
  throw new Error('代管已结束，请重新选择品牌');
}

const ACCESS_KEY = 'trace_access_token';
const REFRESH_KEY = 'trace_refresh_token';

export function getAccessToken(): string | null {
  return localStorage.getItem(ACCESS_KEY);
}

export function getRefreshToken(): string | null {
  return localStorage.getItem(REFRESH_KEY);
}

export function setTokens(accessToken: string, refreshToken: string) {
  localStorage.setItem(ACCESS_KEY, accessToken);
  localStorage.setItem(REFRESH_KEY, refreshToken);
}

export function clearTokens() {
  selectScope(null);
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
}

let refreshing: Promise<boolean> | null = null;

async function tryRefresh(): Promise<boolean> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return false;
  if (!refreshing) {
    refreshing = fetch('/api/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    })
      .then(async (res) => {
        if (!res.ok) {
          clearTokens();
          return false;
        }
        const data = await res.json();
        setTokens(data.accessToken, data.refreshToken);
        return true;
      })
      .catch(() => false)
      .finally(() => {
        refreshing = null;
      });
  }
  return refreshing;
}

export async function apiFetch<T = any>(
  path: string,
  options: RequestInit & { skipAuth?: boolean } = {},
  target?: Scope,
): Promise<T> {
  const headers: Record<string, string> = {
    ...((options.headers as Record<string, string>) || {}),
  };
  if (!(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const scope = target ?? businessScope(path);
  if (!options.skipAuth) {
    if (scope) headers['X-Brand-Id'] = scope.brandId;
    const token = scope?.token || getAccessToken();
    if (token) headers['Authorization'] = `Bearer ${token}`;
  }

  let res = await fetch(path.startsWith('/api') ? path : `/api${path}`, {
    ...options,
    headers,
  });

  if (res.status === 401 && scope?.token) {
    if (scope === active) endDelegation();
    throw new Error('该品牌的代管授权已过期，请重新选择品牌');
  }
  if (res.status === 401 && !options.skipAuth && getRefreshToken()) {
    const ok = await tryRefresh();
    if (ok) {
      headers['Authorization'] = `Bearer ${getAccessToken()}`;
      res = await fetch(path.startsWith('/api') ? path : `/api${path}`, {
        ...options,
        headers,
      });
    }
  }

  if (!res.ok) {
    let msg = `请求失败 (${res.status})`;
    try {
      const err = await res.json();
      msg = Array.isArray(err.message) ? err.message.join('；') : err.message || msg;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }

  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) {
    return res.json();
  }
  return res.text() as unknown as T;
}

export async function uploadFile(file: File): Promise<{ url: string; originalName: string }> {
  const fd = new FormData();
  fd.append('file', file);
  return apiFetch('/uploads', { method: 'POST', body: fd });
}

export async function downloadWithAuth(path: string, filename: string, target?: Scope) {
  const scope = target ?? businessScope(path);
  const token = scope?.token || getAccessToken();
  const res = await fetch(path.startsWith('/api') ? path : `/api${path}`, {
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(scope ? { "X-Brand-Id": scope.brandId } : {}) },
  });
  if (!res.ok) throw new Error('下载失败');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
