<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { BrandStatus, themeByKey } from '@trace/shared';
import { useAuthStore } from '@/stores/auth';
import { useRouter } from 'vue-router';
import { apiFetch } from '@/api/client';
import { useUiStore } from '@/stores/ui';
import AppIcon from '@/components/AppIcon.vue';
import AppModal from '@/components/AppModal.vue';

const ui = useUiStore();
const brands = ref<any[]>([]);
const plans = ref<any[]>([]);
const modalOpen = ref(false);
const router = useRouter();
const auth = useAuthStore();
const form = ref<any>({});
const busy = ref(false);
const error = ref('');
const serviceDate = (value: string) => value
  ? new Date(Date.parse(value) + 8 * 3600000).toISOString().slice(0, 10) : '';
const expired = (b: any) => b.expiresAt && Date.parse(b.expiresAt) <= Date.now();

async function load() {
  try {
    [brands.value, plans.value] = await Promise.all([apiFetch('/platform/brands'), apiFetch('/platform/plans')]);
  } catch (e: any) { ui.toast(e.message, 'bad'); }
}

function applyPlan() {
  const plan = plans.value.find(p => p.id === form.value.planId);
  if (plan) Object.assign(form.value, { quotaCodes: plan.maxCodes });
}

function open(b?: any) {
  error.value = '';
  form.value = b ? { ...b, date: serviceDate(b.expiresAt) } : {
    name: '', englishName: '', slug: '', codePrefix: '', adminUsername: '', adminPassword: '',
    planId: (plans.value.find(p => p.isDefault) || plans.value[0])?.id || '',
    quotaCodes: 100000, date: '',
  };
  if (!b) applyPlan();
  modalOpen.value = true;
}

function close() {
  modalOpen.value = false;
  form.value = {};
}

async function save() {
  if (busy.value) return;
  busy.value = true;
  const f = form.value;
  try {
    await apiFetch('/platform/brands' + (f.id ? '/' + f.id : ''), {
      method: f.id ? 'PATCH' : 'POST',
      body: JSON.stringify({
        name: f.name, englishName: f.englishName, planId: f.planId,
        quotaCodes: f.quotaCodes,
        expiresAt: f.date ? f.date + 'T23:59:59.999+08:00' : null,
        ...(f.isSelfOperated ? { unlimitedCodes: f.unlimitedCodes, slug: f.slug, codePrefix: f.codePrefix } : {}),
        ...(!f.id ? { slug: f.slug, codePrefix: f.codePrefix, adminUsername: f.adminUsername, adminPassword: f.adminPassword } : {}),
      }),
    });
    ui.toast(f.id ? '品牌资料已更新' : '已开通品牌及管理员账号 ' + f.adminUsername);
    close();
    await load();
    await auth.refreshProfile();
  } catch (e: any) { error.value = e.message; }
  finally { busy.value = false; }
}

const target = ref<any>(null);
const password = ref('');
const repeat = ref('');
function startReset(brand: any) {
  target.value = brand;
  password.value = repeat.value = error.value = '';
}
async function resetPassword() {
  if (busy.value || !target.value) return;
  if (password.value !== repeat.value) { error.value = '两次输入的密码不一致'; return; }
  busy.value = true;
  try {
    await apiFetch('/platform/brands/' + target.value.id + '/password', {
      method: 'PATCH', body: JSON.stringify({ username: target.value.adminUsername, password: password.value }),
    });
    ui.toast('密码已重置，请使用新密码登录');
    startReset(null);
  } catch (e: any) { error.value = e.message; }
  finally { busy.value = false; }
}

async function toggleStatus(b: any) {
  const next = b.status === BrandStatus.ACTIVE ? BrandStatus.SUSPENDED : BrandStatus.ACTIVE;
  if (next === BrandStatus.SUSPENDED && !confirm('确认停用「' + b.name + '」？该品牌账号将无法进入后台。')) return;
  try {
    await apiFetch('/platform/brands/' + b.id, { method: 'PATCH', body: JSON.stringify({ status: next }) });
    await load();
    await auth.refreshProfile();
  } catch (e: any) { ui.toast(e.message, 'bad'); }
}

async function enter(id: string) {
  try { if (await auth.switchBrand(id)) await router.push('/admin/dashboard'); } catch (e: any) { ui.toast(e.message, 'bad'); }
}

onMounted(load);
</script>

<template>
  <div>
    <div class="page-head">
      <div>
        <h1>品牌管理</h1>
        <p>自营品牌使用超级管理员账号，点击「进入代管」可管理对应品牌，单次最长 30 分钟。</p>
      </div>
      <div class="head-actions">
        <button class="btn btn-primary" type="button" @click="open()"><AppIcon name="plus" />开通新品牌</button>
      </div>
    </div>

    <section class="panel">
      <div class="table-wrap">
        <table class="dtable">
          <thead>
            <tr>
              <th>品牌 / 标识</th>
              <th>登录账号</th>
              <th>码前缀</th>
              <th>风格 / 套餐</th>
              <th>用量 / 配额</th>
              <th>状态</th>
              <th class="actions">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="b in brands" :key="b.id">
              <td data-label="品牌 / 标识">
                <div class="cell-strong">{{ b.name }} <span v-if="b.isSelfOperated" class="pill ok">自营</span></div>
                <div class="cell-sub mono">/b/{{ b.slug }}</div>
              </td>
              <td data-label="登录账号">{{ b.isSelfOperated ? '超级管理员' : b.adminUsername || '暂无可用账号' }}</td>
              <td data-label="码前缀" class="mono cell-code">{{ b.codePrefix }}</td>
              <td data-label="消费端风格"><span class="pill info">{{ themeByKey(b.theme).name }}</span><div class="cell-sub">{{ b.plan?.name }}</div></td>
              <td data-label="用量 / 配额">
                <div class="small">{{ b._count?.codes || 0 }} / {{ b.isSelfOperated && b.unlimitedCodes ? '不限' : b.quotaCodes }} 码（本年）</div>
              </td>
              <td data-label="状态">
                <span class="pill" :class="b.status === 'ACTIVE' && !expired(b) ? 'ok' : 'bad'">{{ b.status !== 'ACTIVE' ? '已停用' : expired(b) ? '已到期' : '正常' }}</span>
                <div class="cell-sub">{{ b.expiresAt ? serviceDate(b.expiresAt) + ' 到期' : '长期有效' }}</div>
              </td>
              <td data-label="操作" class="actions">
                <button class="btn btn-ghost btn-sm" v-if="!b.isSelfOperated || auth.isSuper" @click="open(b)">编辑</button>
                <template v-if="auth.isSuper">
                  <button v-if="!b.isSelfOperated && b.adminUsername" class="btn btn-ghost btn-sm" @click="startReset(b)">重置密码</button>
                  <button class="btn btn-ghost btn-sm" :disabled="b.status !== 'ACTIVE' || !!expired(b)" @click="enter(b.id)">{{ b.isSelfOperated ? '自营工作台' : '进入代管' }}</button>
                </template>
                <router-link :to="`/b/${b.slug}`" class="btn btn-ghost btn-sm"><AppIcon name="eye" />主页</router-link>
                <button class="btn btn-ghost btn-sm" type="button" v-if="!b.isSelfOperated || auth.isSuper" @click="toggleStatus(b)">
                  {{ b.status === 'ACTIVE' ? '停用' : '启用' }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <AppModal :open="!!target" title="重置品牌密码" @close="!busy && startReset(null)">
      <form v-if="target" id="reset-brand" @submit.prevent="resetPassword">
        <p>{{ target.name }} · {{ target.adminUsername }}</p>
        <p class="cell-sub">重置后，该品牌账号将在所有设备上退出登录。</p>
        <label class="field">新密码<input type="password" v-model="password" required minlength="8" autocomplete="new-password" placeholder="至少 8 位" /></label>
        <label class="field">确认新密码<input type="password" v-model="repeat" required minlength="8" autocomplete="new-password" /></label>
        <p v-if="error" class="care" role="alert">{{ error }}</p>
      </form>
      <template #footer>
        <button class="btn btn-secondary" :disabled="busy" @click="startReset(null)">取消</button>
        <button class="btn btn-primary" form="reset-brand" type="submit" :disabled="busy">确认重置</button>
      </template>
    </AppModal>

    <AppModal :open="modalOpen" :title="form.id ? '编辑品牌' : '开通新品牌'" @close="!busy && close()">
      <form id="brand-form" class="form-grid" @submit.prevent="save">
        <div class="form-grid cols-2">
          <label class="field">品牌名称<input required v-model.trim="form.name" /></label>
          <label class="field">英文名称<input v-model.trim="form.englishName" /></label>
          <label class="field">品牌标识<input required :disabled="!!form.identifiersLocked" pattern="[a-z0-9\-]{2,}" v-model.trim="form.slug" placeholder="小写字母、数字或连字符" /></label>
          <label class="field">码前缀<input required :disabled="!!form.identifiersLocked" pattern="[A-Za-z0-9]{2,}" v-model.trim="form.codePrefix" placeholder="至少两位字母或数字" /></label>
          <label v-if="!form.isSelfOperated" class="field">服务套餐<select v-model="form.planId" @change="applyPlan">
            <option v-for="p in plans" :key="p.id" :value="p.id">{{ p.name }}</option>
          </select></label>
          <label class="field">有效期至（北京时间，留空长期）<input type="date" v-model="form.date" /></label>
          <label v-if="form.isSelfOperated" class="checkbox-row"><input type="checkbox" v-model="form.unlimitedCodes" />自营品牌不限年度赋码量</label>
          <label v-if="!form.unlimitedCodes" class="field">年度赋码配额<input required type="number" min="1" v-model.number="form.quotaCodes" /></label>
          <template v-if="!form.id">
            <label class="field">品牌登录账号<input required v-model.trim="form.adminUsername" autocomplete="off" /></label>
            <label class="field">初始密码<input required minlength="8" v-model="form.adminPassword" type="password" autocomplete="new-password" placeholder="至少 8 位" /></label>
          </template>
        </div>
        <p v-if="form.isSelfOperated" class="cell-sub">首次赋码后品牌标识和码前缀将锁定。每次最多生成 50,000 枚码。</p>
        <p v-else class="cell-sub">切换套餐将填入默认配额，可再单独调整。服务到期后暂停后台与开放接口，保留消费者查验。</p>
        <p v-if="error" class="care" role="alert">{{ error }}</p>
      </form>
      <template #footer>
        <button class="btn btn-secondary" :disabled="busy" @click="close">取消</button>
        <button class="btn btn-primary" :disabled="busy" form="brand-form" type="submit">{{ busy ? '保存中…' : form.id ? '保存' : '确认开通' }}</button>
      </template>
    </AppModal>
  </div>
</template>
