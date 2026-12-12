<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { DEFAULT_RISK_CONFIG, ROLE_LABELS, THEMES, themeByKey, UserRole } from '@trace/shared';
import { apiFetch, downloadWithAuth } from '@/api/client';
import { useAuthStore } from '@/stores/auth';
import { useUiStore } from '@/stores/ui';
import { fmtDateTime } from '@/utils/format';
import AppIcon from '@/components/AppIcon.vue';
import AppModal from '@/components/AppModal.vue';

const auth = useAuthStore();
const ui = useUiStore();

const tab = ref<'brand' | 'team' | 'apikeys' | 'audit'>('brand');
const brand = ref<any>(null);
const counts = ref<any>({});
const themeDraft = ref('atelier');
const risk = ref({ ...DEFAULT_RISK_CONFIG });
const brandForm = ref({ name: '', englishName: '', description: '', servicePhone: '', website: '' });

const users = ref<any[]>([]);
const userModal = ref(false);
const userForm = ref({ username: '', password: '', displayName: '', role: UserRole.BRAND_QA, phone: '' });

const apiKeys = ref<any[]>([]);
const newKeyName = ref('');
const createdPlainKey = ref('');
const audits = ref<any[]>([]);

const draftThemeObj = computed(() => themeByKey(themeDraft.value));

async function loadSettings() {
  const res = await apiFetch('/admin/settings');
  brand.value = res.brand;
  counts.value = res.counts || {};
  themeDraft.value = res.brand?.theme || 'atelier';
  brandForm.value = {
    name: res.brand?.name || '',
    englishName: res.brand?.englishName || '',
    description: res.brand?.description || '',
    servicePhone: res.brand?.servicePhone || '',
    website: res.brand?.website || '',
  };
  risk.value = { ...DEFAULT_RISK_CONFIG, ...(res.brand?.riskConfig || {}) };
}

async function saveTheme() {
  try {
    await apiFetch('/admin/settings', { method: 'PATCH', body: JSON.stringify({ theme: themeDraft.value }) });
    await auth.refreshProfile();
    await loadSettings();
    ui.toast(`消费者端风格已更新为「${draftThemeObj.value.name}」`);
  } catch (err: any) {
    ui.toast(err.message || '保存失败', 'bad');
  }
}

async function saveBrandProfile() {
  try {
    await apiFetch('/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify({ ...brandForm.value, riskConfig: risk.value }),
    });
    await auth.refreshProfile();
    await loadSettings();
    ui.toast('品牌信息与风控配置已保存');
  } catch (err: any) {
    ui.toast(err.message || '保存失败', 'bad');
  }
}

async function loadTeam() {
  users.value = await apiFetch('/admin/users');
}

async function createUser() {
  if (!userForm.value.username || !userForm.value.password) return ui.toast('请填写账号和密码', 'bad');
  try {
    await apiFetch('/admin/users', { method: 'POST', body: JSON.stringify(userForm.value) });
    userModal.value = false;
    userForm.value = { username: '', password: '', displayName: '', role: UserRole.BRAND_QA, phone: '' };
    ui.toast('团队账号已创建');
    await loadTeam();
  } catch (err: any) {
    ui.toast(err.message || '创建失败', 'bad');
  }
}

async function loadKeys() {
  apiKeys.value = await apiFetch('/admin/api-keys');
}

async function createKey() {
  try {
    const res = await apiFetch('/admin/api-keys', { method: 'POST', body: JSON.stringify({ name: newKeyName.value || 'ERP 接口密钥' }) });
    createdPlainKey.value = res.plainKey;
    newKeyName.value = '';
    ui.toast('API Key 已生成，请妥善保存');
    await loadKeys();
  } catch (err: any) {
    ui.toast(err.message || '生成失败', 'bad');
  }
}

async function deleteKey(id: string) {
  await apiFetch(`/admin/api-keys/${id}`, { method: 'DELETE' });
  ui.toast('已吊销密钥');
  await loadKeys();
}

async function loadAudit() {
  audits.value = await apiFetch('/admin/audit');
}

async function exportJson() {
  await downloadWithAuth('/admin/export', `brand-${brand.value?.slug || 'data'}.json`);
  ui.toast('数据导出已开始');
}

onMounted(loadSettings);
</script>

<template>
  <div>
    <div class="page-head">
      <div>
        <h1>品牌与系统设置</h1>
        <p>配置品牌资料、消费者端主题风格、防伪风控阈值、子账号与开放 API。</p>
      </div>
      <div class="head-actions">
        <button class="btn btn-secondary" type="button" @click="exportJson"><AppIcon name="download" />导出 JSON</button>
      </div>
    </div>

    <div class="tab-pills" style="margin-bottom: 14px">
      <button type="button" class="tab-pill" :class="{ 'is-active': tab === 'brand' }" @click="tab = 'brand'">品牌资料与主题</button>
      <button type="button" class="tab-pill" :class="{ 'is-active': tab === 'team' }" @click="tab = 'team'; loadTeam()">团队与角色</button>
      <button type="button" class="tab-pill" :class="{ 'is-active': tab === 'apikeys' }" @click="tab = 'apikeys'; loadKeys()">开放 API</button>
      <button type="button" class="tab-pill" :class="{ 'is-active': tab === 'audit' }" @click="tab = 'audit'; loadAudit()">审计日志</button>
    </div>

    <div v-if="tab === 'brand'" class="settings-grid">
      <!-- 5 Theme Picker -->
      <section class="panel panel-pad settings-theme">
        <div class="settings-theme-head">
          <div>
            <h2 class="settings-title">消费者端风格（5 套行业主题）</h2>
            <p class="help">消费者扫码查看本品牌商品与品牌主页时统一使用此风格，后台保持中性。</p>
          </div>
          <span class="pill info"><span class="dot" />线上：{{ themeByKey(brand?.theme).name }}</span>
        </div>

        <div class="theme-pick-grid">
          <button
            v-for="x in THEMES"
            :key="x.key"
            type="button"
            class="theme-card theme-pick"
            :class="{ 'is-picked': x.key === themeDraft, 'is-current': x.key === brand?.theme }"
            :style="{ '--sw1': x.swatches[0], '--sw2': x.swatches[1], '--sw3': x.swatches[2], '--sw4': x.swatches[3], '--sw-ink': x.bandInk }"
            @click="themeDraft = x.key"
          >
            <span class="theme-card-band" aria-hidden="true"><span class="theme-card-aa">Aa</span></span>
            <span class="theme-card-body">
              <span class="theme-card-top">
                <span class="theme-card-en">{{ x.en }}</span>
                <span class="theme-card-state">{{ x.key === brand?.theme ? '线上使用中' : x.key === themeDraft ? '已选择' : '选择' }}</span>
              </span>
              <span class="theme-card-name">{{ x.name }}</span>
              <span class="theme-card-aud">{{ x.audience }}</span>
              <span class="theme-card-swatches" aria-hidden="true">
                <i v-for="(c, i) in x.swatches" :key="i" :style="{ background: c }" />
              </span>
            </span>
          </button>
        </div>

        <div class="settings-preview-head">
          <h3 class="settings-title">扫码结果预览 · {{ draftThemeObj.name }}</h3>
        </div>
        <div class="consumer theme-preview" :data-theme="draftThemeObj.key">
          <div class="preview-chrome">
            <span class="preview-seal">{{ (brand?.name || '牌').slice(0, 1) }}</span>
            <span class="preview-brand"><strong>{{ brand?.name || '示例品牌' }}</strong><small>{{ brand?.englishName || 'Garment Traceability' }}</small></span>
            <span class="preview-chip">查验结果</span>
          </div>
          <div class="preview-body">
            <section class="verdict tone-ok">
              <div class="verdict-seal">真</div>
              <div><span class="verdict-en">Verification Record</span><h1>正品，信息一致</h1><p>已核对产品档案、批次、工序与质检记录。</p></div>
              <div class="verdict-side"><span class="code">{{ brand?.codePrefix || 'CZ' }}-WC-B2401-0007</span><span class="pill ok"><span class="dot" />正常</span></div>
            </section>
          </div>
        </div>

        <div class="settings-actions">
          <button class="btn btn-primary" type="button" :disabled="themeDraft === brand?.theme" @click="saveTheme">
            <AppIcon name="check" />保存并应用到消费者端
          </button>
        </div>
      </section>

      <!-- Brand Profile & Risk Config -->
      <section class="panel panel-pad">
        <h2 class="settings-title">品牌基础资料</h2>
        <div class="form-grid" style="margin-top: 12px">
          <div class="field"><label>品牌名称</label><input v-model="brandForm.name" type="text" /></div>
          <div class="field"><label>英文名</label><input v-model="brandForm.englishName" type="text" /></div>
          <div class="field"><label>官方客服电话</label><input v-model="brandForm.servicePhone" type="text" /></div>
          <div class="field"><label>品牌简介</label><textarea v-model="brandForm.description" rows="2" /></div>
        </div>
      </section>

      <section class="panel panel-pad">
        <h2 class="settings-title">防伪风控阈值</h2>
        <div class="form-grid" style="margin-top: 12px">
          <div class="form-grid cols-2">
            <div class="field"><label>高频时间窗（小时）</label><input v-model.number="risk.recentHours" type="number" min="1" /></div>
            <div class="field"><label>高频预警次数</label><input v-model.number="risk.recentThreshold" type="number" min="2" /></div>
          </div>
          <div class="field"><label>防伪码连续失败自动冻结次数</label><input v-model.number="risk.maxPinFailures" type="number" min="3" /></div>
          <div class="checkbox-row">
            <input id="cross-alert" v-model="risk.enableCrossRegionAlert" type="checkbox" />
            <label for="cross-alert">启用异地扫码 / 渠道防窜货自动预警</label>
          </div>
          <button class="btn btn-primary" type="button" @click="saveBrandProfile">保存品牌与风控设置</button>
        </div>
      </section>
    </div>

    <section v-else-if="tab === 'team'" class="panel">
      <div class="panel-head">
        <h2>团队账号（配额上限 {{ brand?.quotaUsers || 10 }} 人）</h2>
        <button class="btn btn-primary btn-sm" type="button" @click="userModal = true"><AppIcon name="plus" />新增账号</button>
      </div>
      <div class="table-wrap">
        <table class="dtable">
          <thead><tr><th>账号</th><th>姓名</th><th>角色</th><th>状态</th><th>最近登录</th></tr></thead>
          <tbody>
            <tr v-for="u in users" :key="u.id">
              <td data-label="账号" class="mono">{{ u.username }}</td>
              <td data-label="姓名">{{ u.displayName }}</td>
              <td data-label="角色"><span class="pill neutral">{{ ROLE_LABELS[u.role as UserRole] || u.role }}</span></td>
              <td data-label="状态"><span class="pill" :class="u.isActive ? 'ok' : 'bad'">{{ u.isActive ? '启用' : '停用' }}</span></td>
              <td data-label="最近登录" class="mono small">{{ fmtDateTime(u.lastLoginAt) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section v-else-if="tab === 'apikeys'" class="panel panel-pad">
      <h2 class="settings-title">开放 API 密钥（ERP / MES 对接）</h2>
      <p class="help">请求 <code>/api/open/v1/*</code> 时在 Header 中携带 <code>X-API-Key</code>。</p>
      <div class="query-row" style="max-width:460px;margin:14px 0">
        <input v-model="newKeyName" type="text" placeholder="密钥备注，如：工厂 MES 推送" />
        <button class="btn btn-primary" type="button" @click="createKey">生成密钥</button>
      </div>
      <div v-if="createdPlainKey" class="care" style="margin-bottom:14px">
        <strong>新生成密钥（仅展示一次）：</strong> <code class="mono">{{ createdPlainKey }}</code>
      </div>
      <div v-if="apiKeys.length" class="table-wrap">
        <table class="dtable">
          <thead><tr><th>名称</th><th>前缀</th><th>最近调用</th><th class="actions">操作</th></tr></thead>
          <tbody>
            <tr v-for="k in apiKeys" :key="k.id">
              <td data-label="名称">{{ k.name }}</td>
              <td data-label="前缀" class="mono">{{ k.keyPrefix }}…</td>
              <td data-label="最近调用" class="mono small">{{ fmtDateTime(k.lastUsedAt) }}</td>
              <td data-label="操作" class="actions"><button class="btn btn-ghost btn-sm" type="button" @click="deleteKey(k.id)">吊销</button></td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section v-else class="panel">
      <div class="table-wrap">
        <table class="dtable">
          <thead><tr><th>时间</th><th>操作人</th><th>动作</th><th>对象</th><th>IP</th></tr></thead>
          <tbody>
            <tr v-for="a in audits" :key="a.id">
              <td data-label="时间" class="mono small">{{ fmtDateTime(a.createdAt) }}</td>
              <td data-label="操作人">{{ a.user?.displayName || '—' }}</td>
              <td data-label="动作" class="mono small">{{ a.action }}</td>
              <td data-label="对象">{{ a.entity }}</td>
              <td data-label="IP" class="mono small">{{ a.ip || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <AppModal :open="userModal" title="新增团队账号" @close="userModal = false">
      <div class="form-grid">
        <div class="field"><label>登录账号 *</label><input v-model="userForm.username" type="text" /></div>
        <div class="field"><label>初始密码 *</label><input v-model="userForm.password" type="password" /></div>
        <div class="field"><label>姓名</label><input v-model="userForm.displayName" type="text" /></div>
        <div class="field">
          <label>角色</label>
          <select v-model="userForm.role">
            <option :value="UserRole.BRAND_ADMIN">品牌管理员</option>
            <option :value="UserRole.BRAND_QA">生产质检员</option>
            <option :value="UserRole.BRAND_WAREHOUSE">仓储作业员</option>
            <option :value="UserRole.BRAND_SUPPORT">客服专员</option>
            <option :value="UserRole.BRAND_VIEWER">只读访客</option>
          </select>
        </div>
      </div>
      <template #footer>
        <button class="btn btn-secondary" type="button" @click="userModal = false">取消</button>
        <button class="btn btn-primary" type="button" @click="createUser">创建账号</button>
      </template>
    </AppModal>
  </div>
</template>
