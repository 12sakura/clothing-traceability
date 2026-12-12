<script setup lang="ts">
import { ROLE_LABELS, type UserRole } from '@trace/shared';
import { ref, onMounted } from 'vue';
import { apiFetch, clearTokens } from '@/api/client';
import { useUiStore } from '@/stores/ui';
import { fmtDateTime } from '@/utils/format';

const oldPassword = ref('');
const newPassword = ref('');
const confirmPassword = ref('');
const saving = ref(false);

async function changePassword() {
  if (newPassword.value !== confirmPassword.value) return ui.toast('两次输入的新密码不一致', 'bad');
  if (oldPassword.value === newPassword.value) return ui.toast('请输入不同于原密码的新密码', 'bad');
  saving.value = true;
  try {
    await apiFetch('/auth/change-password', { method: 'POST', body: JSON.stringify({
      oldPassword: oldPassword.value, newPassword: newPassword.value,
    }) });
    clearTokens();
    location.replace('/login');
  } catch (e: any) { ui.toast(e.message, 'bad'); }
  finally { saving.value = false; }
}

const labels: Record<string, string> = {
  RESET_BRAND_PASSWORD: '重置品牌密码', SET_BRAND_ACCESS: '调整跨品牌授权', REMOVE_BRAND_ACCESS: '撤销跨品牌授权', ENTER_BRAND: '进入品牌代管',
  CREATE_BRAND_USER: '创建账号', UPDATE_BRAND_USER: '更新账号', AUTH_LOGIN: '登录',
};
const ui = useUiStore();
const setting = ref({ platformName: '', englishName: '', agreement: '', announcement: '' });
const plans = ref<any[]>([]);
const audits = ref<any[]>([]);

async function load() {
  const [s, p, a] = await Promise.all([
    apiFetch('/platform/settings'),
    apiFetch('/platform/plans'),
    apiFetch('/platform/audit?limit=40'),
  ]);
  setting.value = {
    platformName: s.platformName || '',
    englishName: s.englishName || '',
    agreement: s.agreement || '',
    announcement: s.announcement || '',
  };
  plans.value = p;
  audits.value = a;
}

async function saveSetting() {
  await apiFetch('/platform/settings', { method: 'PATCH', body: JSON.stringify(setting.value) });
  ui.toast('平台设置已保存');
}

onMounted(load);
</script>

<template>
  <div>
    <div class="page-head">
      <div>
        <h1>套餐与平台设置</h1>
        <p>配置平台名称、入驻协议、版本配额与平台级操作审计。</p>
      </div>
    </div>

    <section class="panel panel-pad" style="margin-bottom:18px">
      <h2 class="settings-title">修改我的密码</h2>
      <form class="form-grid" style="margin-top:12px" @submit.prevent="changePassword">
        <label class="field">当前密码<input required type="password" autocomplete="current-password" v-model="oldPassword" /></label>
        <div class="form-grid cols-2">
          <label class="field">新密码<input required minlength="8" type="password" autocomplete="new-password" placeholder="至少 8 位" v-model="newPassword" /></label>
          <label class="field">确认新密码<input required minlength="8" type="password" autocomplete="new-password" v-model="confirmPassword" /></label>
        </div>
        <button class="btn btn-secondary" :disabled="saving">修改并重新登录</button>
      </form>
    </section>
    <div class="settings-grid">
      <section class="panel panel-pad">
        <h2 class="settings-title">平台基础信息</h2>
        <div class="form-grid" style="margin-top:12px">
          <div class="field"><label>平台名称</label><input v-model="setting.platformName" type="text" /></div>
          <div class="field"><label>英文名</label><input v-model="setting.englishName" type="text" /></div>
          <div class="field"><label>平台公告</label><input v-model="setting.announcement" type="text" /></div>
          <div class="field"><label>品牌入驻协议</label><textarea v-model="setting.agreement" rows="3" /></div>
          <button class="btn btn-primary" type="button" @click="saveSetting">保存平台设置</button>
        </div>
      </section>

      <section class="panel panel-pad">
        <h2 class="settings-title">套餐配额方案</h2>
        <div class="mini-list" style="margin-top:12px">
          <div v-for="p in plans" :key="p.id" class="mini-row">
            <div class="mini-main">
              <div class="mini-title">{{ p.name }} <span class="mono small">({{ p.code }})</span></div>
              <div class="mini-sub">赋码上限 {{ p.maxCodes.toLocaleString() }} · 已使用 {{ p._count?.brands || 0 }} 家品牌</div>
            </div>
            <span class="pill neutral">¥{{ p.pricePerYear }}/年</span>
          </div>
        </div>
      </section>
    </div>

    <section class="panel" style="margin-top:18px">
      <div class="panel-head"><h2>平台审计日志</h2></div>
      <div class="table-wrap">
        <table class="dtable">
          <thead><tr><th>时间</th><th>操作人</th><th>品牌</th><th>动作</th><th>IP</th></tr></thead>
          <tbody>
            <tr v-for="a in audits" :key="a.id">
              <td data-label="时间" class="mono small">{{ fmtDateTime(a.createdAt) }}</td>
              <td data-label="操作人">{{ a.user?.displayName || '—' }}</td>
              <td data-label="品牌">{{ a.brand?.name || '平台级' }}</td>
              <td data-label="动作" class="mono small">{{ labels[a.action] || a.action }}
                <div v-if="a.detail?.username" class="cell-sub">
                  {{ a.detail.username }} · {{ ROLE_LABELS[a.detail.previousRole as UserRole] || '—' }} → {{ ROLE_LABELS[a.detail.role as UserRole] || '—' }}
                </div>
              </td>
              <td data-label="IP" class="mono small">{{ a.ip || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>
