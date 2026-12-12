<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { PROCESS_STAGES } from '@trace/shared';
import { apiFetch, uploadFile } from '@/api/client';
import { useUiStore } from '@/stores/ui';
import { fmtDate } from '@/utils/format';
import AppIcon from '@/components/AppIcon.vue';
import AppModal from '@/components/AppModal.vue';

const router = useRouter();
const ui = useUiStore();

const batches = ref<any[]>([]);
const products = ref<any[]>([]);
const modalOpen = ref(false);
const editingId = ref('');
const form = ref({
  code: '',
  productId: '',
  factory: '',
  factoryCode: '',
  producedAt: new Date().toISOString().slice(0, 10),
  quantity: 500,
  authorizedRegions: '',
  note: '',
});

const procOpen = ref(false);
const activeBatch = ref<any>(null);
const procForm = ref({
  stage: PROCESS_STAGES[0],
  at: new Date().toISOString().slice(0, 10),
  location: '',
  operator: '',
  note: '',
  photoUrl: '',
});

async function load() {
  const [b, p] = await Promise.all([apiFetch('/admin/batches'), apiFetch('/admin/products')]);
  batches.value = b;
  products.value = p;
  if (activeBatch.value) {
    activeBatch.value = b.find((x: any) => x.id === activeBatch.value.id) || null;
  }
}

function openCreate() {
  if (!products.value.length) {
    ui.toast('请先新增产品档案', 'bad');
    return;
  }
  editingId.value = '';
  form.value = {
    code: `B${new Date().getFullYear().toString().slice(-2)}${String(batches.value.length + 1).padStart(2, '0')}`,
    productId: products.value[0].id,
    factory: '',
    factoryCode: '',
    producedAt: new Date().toISOString().slice(0, 10),
    quantity: 500,
    authorizedRegions: '上海 / 江苏 / 浙江',
    note: '',
  };
  modalOpen.value = true;
}

function openEdit(b: any) {
  editingId.value = b.id;
  form.value = {
    code: b.code,
    productId: b.productId,
    factory: b.factory,
    factoryCode: b.factoryCode || '',
    producedAt: b.producedAt ? fmtDate(b.producedAt) : '',
    quantity: b.quantity || 500,
    authorizedRegions: (b.authorizedRegions || []).join(' / '),
    note: b.note || '',
  };
  modalOpen.value = true;
}

async function saveBatch() {
  try {
    if (editingId.value) {
      await apiFetch(`/admin/batches/${editingId.value}`, { method: 'PATCH', body: JSON.stringify(form.value) });
    } else {
      await apiFetch('/admin/batches', { method: 'POST', body: JSON.stringify(form.value) });
    }
    modalOpen.value = false;
    ui.toast('批次已保存');
    await load();
  } catch (err: any) {
    ui.toast(err.message || '保存失败', 'bad');
  }
}

function openProcesses(b: any) {
  activeBatch.value = b;
  procForm.value = { stage: PROCESS_STAGES[0], at: new Date().toISOString().slice(0, 10), location: '', operator: '', note: '', photoUrl: '' };
  procOpen.value = true;
}

async function uploadProcPhoto(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  try {
    const up = await uploadFile(file);
    procForm.value.photoUrl = up.url;
    ui.toast('现场照片已上传');
  } catch (err: any) {
    ui.toast(err.message || '上传失败', 'bad');
  }
}

async function addProcess() {
  if (!activeBatch.value) return;
  try {
    await apiFetch(`/admin/batches/${activeBatch.value.id}/processes`, {
      method: 'POST',
      body: JSON.stringify(procForm.value),
    });
    ui.toast('工序节点已添加');
    procForm.value.location = '';
    procForm.value.operator = '';
    procForm.value.note = '';
    procForm.value.photoUrl = '';
    await load();
  } catch (err: any) {
    ui.toast(err.message || '添加失败', 'bad');
  }
}

async function deleteProcess(stepId: string) {
  if (!activeBatch.value) return;
  await apiFetch(`/admin/batches/${activeBatch.value.id}/processes/${stepId}`, { method: 'DELETE' });
  ui.toast('工序节点已删除');
  await load();
}

onMounted(load);
</script>

<template>
  <div>
    <div class="page-head">
      <div>
        <h1>生产批次</h1>
        <p>登记工厂、产量、授权销售区域与工序节点，构成消费者可见的生产时间轴。</p>
      </div>
      <div class="head-actions">
        <button class="btn btn-primary" type="button" @click="openCreate"><AppIcon name="plus" />新增批次</button>
      </div>
    </div>

    <section class="panel">
      <div v-if="batches.length" class="table-wrap">
        <table class="dtable">
          <thead>
            <tr>
              <th>批次 / 产品</th>
              <th>工厂</th>
              <th>生产日期</th>
              <th>批次量</th>
              <th>工序</th>
              <th>授权区域</th>
              <th class="actions">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="b in batches" :key="b.id">
              <td data-label="批次 / 产品">
                <div class="cell-strong mono">{{ b.code }}</div>
                <div class="cell-sub">{{ b.product?.name }}</div>
              </td>
              <td data-label="工厂">
                <div>{{ b.factory }}</div>
                <div class="cell-sub mono">{{ b.factoryCode || '—' }}</div>
              </td>
              <td data-label="生产日期">{{ fmtDate(b.producedAt) }}</td>
              <td data-label="批次量"><span class="num">{{ b.quantity || '—' }}</span></td>
              <td data-label="工序"><span class="num">{{ b.processes?.length || 0 }} 节点</span></td>
              <td data-label="授权区域"><span class="small">{{ b.authorizedRegions?.join('、') || '未限制' }}</span></td>
              <td data-label="操作" class="actions">
                <button class="btn btn-ghost btn-sm" type="button" @click="openEdit(b)"><AppIcon name="edit" />编辑</button>
                <button class="btn btn-ghost btn-sm" type="button" @click="openProcesses(b)"><AppIcon name="clock" />工序</button>
                <button class="btn btn-ghost btn-sm" type="button" @click="router.push(`/admin/codes?batchId=${b.id}`)">
                  <AppIcon name="qr" />码 {{ b._count?.codes || 0 }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else class="empty-state"><h3>还没有生产批次</h3></div>
    </section>

    <AppModal :open="modalOpen" :title="editingId ? '编辑批次' : '新增生产批次'" @close="modalOpen = false">
      <div class="form-grid">
        <div class="form-grid cols-2">
          <div class="field"><label>批次号 <span class="req">*</span></label><input v-model="form.code" type="text" /></div>
          <div class="field">
            <label>关联产品 <span class="req">*</span></label>
            <select v-model="form.productId">
              <option v-for="p in products" :key="p.id" :value="p.id">{{ p.name }}（{{ p.styleNo }}）</option>
            </select>
          </div>
        </div>
        <div class="form-grid cols-2">
          <div class="field"><label>生产工厂 <span class="req">*</span></label><input v-model="form.factory" type="text" /></div>
          <div class="field"><label>工厂编号</label><input v-model="form.factoryCode" type="text" /></div>
        </div>
        <div class="form-grid cols-2">
          <div class="field"><label>生产日期</label><input v-model="form.producedAt" type="date" /></div>
          <div class="field"><label>批次数量</label><input v-model.number="form.quantity" type="number" min="1" /></div>
        </div>
        <div class="field">
          <label>授权销售区域</label>
          <input v-model="form.authorizedRegions" type="text" placeholder="如：上海 / 江苏 / 浙江" />
          <p class="help">用于异地扫码与窜货预警判定，多个省份用斜杠或逗号分隔。</p>
        </div>
        <div class="field"><label>备注</label><textarea v-model="form.note" rows="2" /></div>
      </div>
      <template #footer>
        <button class="btn btn-secondary" type="button" @click="modalOpen = false">取消</button>
        <button class="btn btn-primary" type="button" @click="saveBatch">保存批次</button>
      </template>
    </AppModal>

    <AppModal :open="procOpen" title="工序管理" :sub="activeBatch ? `${activeBatch.code} · ${activeBatch.factory}` : ''" wide @close="procOpen = false">
      <div v-if="activeBatch" class="stack">
        <div v-if="activeBatch.processes?.length" class="timeline">
          <div v-for="(p, i) in activeBatch.processes" :key="p.id" class="tl-item" :class="{ 'is-last': i === activeBatch.processes.length - 1 }">
            <div class="tl-date">{{ fmtDate(p.at) }}</div>
            <div class="tl-rail"><span class="tl-dot" /></div>
            <div class="tl-body">
              <div class="row-between-inline">
                <div class="tl-stage">{{ p.stage }}</div>
                <button class="btn btn-ghost btn-sm" type="button" @click="deleteProcess(p.id)"><AppIcon name="trash" /></button>
              </div>
              <div class="tl-meta">{{ p.location || '—' }}{{ p.operator ? ` · ${p.operator}` : '' }}</div>
              <div v-if="p.note" class="tl-note">{{ p.note }}</div>
            </div>
          </div>
        </div>
        <div v-else class="chart-empty">还没有工序节点，请在下方添加。</div>
        <hr class="rule" />
        <div class="form-grid">
          <div class="form-grid cols-2">
            <div class="field">
              <label>工序阶段</label>
              <select v-model="procForm.stage"><option v-for="s in PROCESS_STAGES" :key="s" :value="s">{{ s }}</option></select>
            </div>
            <div class="field"><label>日期</label><input v-model="procForm.at" type="date" /></div>
          </div>
          <div class="form-grid cols-2">
            <div class="field"><label>地点 / 车间</label><input v-model="procForm.location" type="text" placeholder="如：织造一车间" /></div>
            <div class="field"><label>操作方</label><input v-model="procForm.operator" type="text" placeholder="负责人或班组" /></div>
          </div>
          <div class="field"><label>说明</label><input v-model="procForm.note" type="text" /></div>
          <div class="field">
            <label>现场照片（可选）</label>
            <input type="file" accept="image/*" @change="uploadProcPhoto" />
          </div>
          <button class="btn btn-secondary" type="button" @click="addProcess"><AppIcon name="plus" />添加工序节点</button>
        </div>
      </div>
    </AppModal>
  </div>
</template>
