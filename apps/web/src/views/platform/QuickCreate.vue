<script setup lang="ts">
import { computed, ref } from 'vue';
import { CATEGORIES, CodeKind } from '@trace/shared';
import QRCode from 'qrcode';
import { apiFetch, downloadWithAuth, type Scope } from '@/api/client';
import { useAuthStore } from '@/stores/auth';
import ProductFields from '@/components/ProductFields.vue';
import BatchFields from '@/components/BatchFields.vue';
import AppModal from '@/components/AppModal.vue';
import AppIcon from '@/components/AppIcon.vue';

type Step = 'products' | 'batches' | 'codes';
const emit = defineEmits<{ changed: [] }>();
const auth = useAuthStore();
const titles: Record<Step, string> = { products: '新增产品', batches: '新增批次', codes: '批量赋码' };
const step = ref<Step>('products');
const open = ref(false);
const busy = ref(false);
const uploading = ref(false);
const error = ref('');
const notice = ref('');
const brandId = computed(() => auth.selfBrand?.id === auth.current ? auth.current : '');
const target = ref<Scope>();
const form = ref<Record<string, any>>({});
const options = ref<any[]>([]);
const result = ref<{ job: { id: string; createdCount: number }; previewSamples: { code: string; url: string; pin: string }[] }>();
const activated = ref<number>();
const ready = computed(() => !!target.value && (step.value === 'products' || options.value.length > 0));
const first = computed(() => result.value?.previewSamples[0]);

async function prepare(next: Step, selected = '', quantity = 1) {
  step.value = next;
  busy.value = true;
  error.value = '';
  options.value = [];
  form.value = {};
  try {
    if (!brandId.value || !auth.user || !auth.isSuper) throw new Error('请先进入自营工作台');
    target.value = { account: auth.user.id, brandId: brandId.value };
    if (next === 'products') {
      form.value = { category: CATEGORIES[0] };
    } else if (next === 'batches') {
      const products = await apiFetch('/admin/products', {}, target.value);
      options.value = products.filter((p: any) => !p.isArchived);
      const day = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
      form.value = { productId: selected || options.value[0]?.id, quantity: 1, producedAt: day,
        code: 'B' + day.replaceAll('-', '').slice(2) + '-' + Date.now().toString(36).toUpperCase().slice(-7) };
    } else {
      options.value = await apiFetch('/admin/batches', {}, target.value);
      form.value = { batchId: selected || options.value[0]?.id, kind: CodeKind.ITEM,
        quantity: Math.min(50000, quantity || 1), withPin: false };
    }
  } catch (e: any) { target.value = undefined; error.value = e.message; }
  finally { busy.value = false; }
}

async function start(next: Step) {
  step.value = next;
  result.value = undefined;
  activated.value = undefined;
  notice.value = error.value = '';
  target.value = undefined;
  open.value = true;
  busy.value = true;
  await prepare(next);
}

async function submit() {
  const scope = target.value;
  if (!ready.value || uploading.value || busy.value || !scope || scope.brandId !== brandId.value || result.value) return;
  if (step.value === 'codes' && form.value.withPin && form.value.quantity > 10) {
    error.value = '防伪码仅显示前 10 条，请减少数量或取消防伪码。';
    return;
  }
  busy.value = true;
  error.value = notice.value = '';
  try {
    const path = step.value === 'codes' ? 'code-jobs' : step.value;
    const data = await apiFetch('/admin/' + path, { method: 'POST', body: JSON.stringify(form.value) }, scope);
    emit('changed');
    if (step.value === 'codes') {
      result.value = data;
    } else {
      notice.value = (step.value === 'products' ? '产品「' + data.name : '批次「' + data.code) + '」已保存，可继续或关闭。';
      await prepare(step.value === 'products' ? 'batches' : 'codes', data.id, data.quantity);
    }
  } catch (e: any) { error.value = e.message; }
  finally { busy.value = false; }
}

async function finish(action: 'activate' | 'png' | 'csv' | 'zip') {
  if (busy.value || !result.value || !target.value) return;
  busy.value = true;
  error.value = '';
  const jobId = result.value.job.id;
  try {
    if (action === 'activate') {
      const res = await apiFetch('/admin/codes/batch-status', {
        method: 'POST', body: JSON.stringify({ jobId, status: 'ACTIVE' }),
      }, target.value);
      activated.value = res.updatedCount;
      emit('changed');
    } else if (action === 'png' && first.value) {
      const link = document.createElement('a');
      link.href = await QRCode.toDataURL(first.value.url, { width: 420, margin: 2 });
      link.download = first.value.code + '.png';
      link.click();
    } else {
      await downloadWithAuth('/admin/code-jobs/' + jobId + '/export?format=' + action,
        'codes-' + jobId + '.' + action, target.value);
    }
  } catch (e: any) { error.value = e.message; }
  finally { busy.value = false; }
}
</script>

<template>
  <div class="quick-actions">
    <template v-for="(label, key) in titles" :key="key">
      <button class="btn" :class="key === 'codes' ? 'btn-primary' : 'btn-secondary'"
        @click="start(key)"><AppIcon :name="key === 'codes' ? 'qr' : 'plus'" />{{ label }}</button>
    </template>
  </div>
  <AppModal :open="open" :title="result ? '赋码完成' : titles[step]" @close="!busy && !uploading && (open = false)">
    <form id="quick-create" class="form-grid" @submit.prevent="submit">
      <p class="cell-sub">自营品牌 · {{ auth.selfBrand?.name }}（{{ auth.selfBrand?.codePrefix }}）</p>
      <p v-if="notice" class="care" role="status">{{ notice }}</p>
      <template v-if="result">
        <strong>本次生成 {{ result.job.createdCount }} 枚，{{ activated == null ? '尚未激活' : '已激活 ' + activated + ' 枚' }}</strong>
        <div v-if="result.job.createdCount === 1 && first" class="mono">{{ first.code }}</div>
        <div v-if="first?.pin" class="care">
          防伪码只显示一次，请在关闭前保存。
          <div v-for="s in result.previewSamples" :key="s.code" class="mono">{{ s.code }} · {{ s.pin }}</div>
        </div>
        <p v-if="first && /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/)/.test(first.url)" class="care">
          当前二维码指向本机，仅适合测试。正式印刷前请配置公网地址后重新导出。
        </p>
        <div class="quick-actions">
          <button v-if="result.job.createdCount === 1" type="button" class="btn btn-secondary" @click="finish('png')">下载二维码 PNG</button>
          <button type="button" class="btn btn-secondary" @click="finish('csv')">下载 CSV</button>
          <button v-if="result.job.createdCount <= 200" type="button" class="btn btn-secondary" @click="finish('zip')">下载 ZIP</button>
        </div>
      </template>
      <p v-else-if="busy" role="status">处理中…</p>
      <template v-else-if="target">
        <ProductFields v-if="step === 'products'" v-model="form" @uploading="uploading = $event" />
        <div v-else-if="!options.length" class="care">
          {{ step === 'batches' ? '该品牌还没有在用产品。' : '该品牌还没有生产批次。' }}
          <button type="button" class="btn btn-secondary btn-sm" @click="prepare(step === 'batches' ? 'products' : 'batches')">
            {{ step === 'batches' ? '先新增产品' : '先新增批次' }}
          </button>
        </div>
        <BatchFields v-else-if="step === 'batches'" v-model="form" :products="options" />
        <template v-else>
          <label class="field">生产批次<select required v-model="form.batchId">
            <option v-for="b in options" :key="b.id" :value="b.id">{{ b.code }} · {{ b.product.name }}</option>
          </select></label>
          <div class="form-grid cols-2">
            <label class="field">码类型<select v-model="form.kind" @change="form.withPin = false">
              <option value="ITEM">件码（每件一个）</option><option value="CARTON">箱码（每箱一个）</option>
            </select></label>
            <label class="field">数量<input required type="number" min="1" max="50000" v-model.number="form.quantity" /></label>
          </div>
          <label v-if="form.kind === 'ITEM'" class="checkbox-row"><input type="checkbox" v-model="form.withPin" />生成涂层防伪码（一次最多 10 枚）</label>
          <p class="cell-sub">生成后可单独激活本次任务。首次赋码将锁定品牌标识和码前缀。</p>
        </template>
      </template>
      <p v-if="error" role="alert" class="field-error">{{ error }}</p>
    </form>
    <template #footer>
      <button class="btn btn-secondary" :disabled="busy || uploading" @click="open = false">关闭</button>
      <button v-if="!result && ready" class="btn btn-primary" :disabled="busy || uploading" form="quick-create" type="submit">
        {{ step === 'products' ? '保存产品' : step === 'batches' ? '保存批次' : '立即生成' }}
      </button>
      <button v-if="result && activated == null" class="btn btn-primary" :disabled="busy" @click="finish('activate')">激活本次生成的码</button>
    </template>
  </AppModal>
</template>
<style scoped>
.quick-actions { display:flex;flex-wrap:wrap;gap:8px }
</style>
