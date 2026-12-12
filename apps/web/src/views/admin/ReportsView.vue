<script setup lang="ts">
import { useAuthStore } from '@/stores/auth';
const access = useAuthStore();
import { ref, onMounted } from 'vue';
import { CONCLUSION_OPTIONS } from '@trace/shared';
import { apiFetch, uploadFile } from '@/api/client';
import { useUiStore } from '@/stores/ui';
import { fmtDate } from '@/utils/format';
import AppIcon from '@/components/AppIcon.vue';
import AppModal from '@/components/AppModal.vue';

const ui = useUiStore();
const reports = ref<any[]>([]);
const batches = ref<any[]>([]);
const modalOpen = ref(false);
const editingId = ref('');
const form = ref({
  batchId: '',
  title: '',
  lab: '',
  standard: '',
  conclusion: CONCLUSION_OPTIONS[0],
  issuedAt: new Date().toISOString().slice(0, 10),
  summary: '',
  fileUrl: '',
  itemsText: '',
});

async function load() {
  const [r, b] = await Promise.all([apiFetch('/admin/reports'), apiFetch('/admin/batches')]);
  reports.value = r;
  batches.value = b;
}

function openCreate() {
  if (!batches.value.length) return ui.toast('请先建立生产批次', 'bad');
  editingId.value = '';
  form.value = {
    batchId: batches.value[0].id,
    title: '',
    lab: '',
    standard: 'GB 18401-2010',
    conclusion: CONCLUSION_OPTIONS[0],
    issuedAt: new Date().toISOString().slice(0, 10),
    summary: '本批次抽样检验项目均符合标准要求。',
    fileUrl: '',
    itemsText: '甲醛含量 | ≤ 75 mg/kg | 未检出 | 合格\npH 值 | 4.0 – 8.5 | 6.5 | 合格',
  };
  modalOpen.value = true;
}

function openEdit(r: any) {
  editingId.value = r.id;
  form.value = {
    batchId: r.batchId,
    title: r.title,
    lab: r.lab,
    standard: r.standard || '',
    conclusion: r.conclusion,
    issuedAt: r.issuedAt ? fmtDate(r.issuedAt) : '',
    summary: r.summary || '',
    fileUrl: r.fileUrl || '',
    itemsText: (r.items || []).map((it: any) => `${it.name} | ${it.requirement} | ${it.result} | ${it.pass ? '合格' : '不合格'}`).join('\n'),
  };
  modalOpen.value = true;
}

function parseItems(text: string) {
  return text
    .split(/\n+/)
    .map((line) => {
      const p = line.split('|').map((s) => s.trim());
      if (!p[0]) return null;
      return { name: p[0], requirement: p[1] || '—', result: p[2] || '—', pass: !(p[3] || '').includes('不合格') };
    })
    .filter(Boolean);
}

async function onUploadFile(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  try {
    const up = await uploadFile(file);
    form.value.fileUrl = up.url;
    ui.toast('报告原件已上传');
  } catch (err: any) {
    ui.toast(err.message || '上传失败', 'bad');
  }
}

async function save() {
  if (!form.value.title || !form.value.lab) return ui.toast('请填写报告名称与检测机构', 'bad');
  const payload = { ...form.value, items: parseItems(form.value.itemsText) };
  try {
    if (editingId.value) {
      await apiFetch(`/admin/reports/${editingId.value}`, { method: 'PATCH', body: JSON.stringify(payload) });
    } else {
      await apiFetch('/admin/reports', { method: 'POST', body: JSON.stringify(payload) });
    }
    modalOpen.value = false;
    ui.toast('检测报告已保存');
    await load();
  } catch (err: any) {
    ui.toast(err.message || '保存失败', 'bad');
  }
}

onMounted(load);
</script>

<template>
  <div>
    <div class="page-head">
      <div>
        <h1>检测报告</h1>
        <p>将质检报告与 PDF/图片原件挂接到批次，消费者扫码后可直接核验。</p>
      </div>
      <div class="head-actions">
        <button v-if="access.canEdit" class="btn btn-primary" type="button" @click="openCreate"><AppIcon name="plus" />新增报告</button>
      </div>
    </div>

    <section class="panel">
      <div v-if="reports.length" class="table-wrap">
        <table class="dtable">
          <thead>
            <tr>
              <th>报告名称</th>
              <th>关联批次</th>
              <th>检测机构</th>
              <th>结论</th>
              <th>签发日期</th>
              <th class="actions">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in reports" :key="r.id">
              <td data-label="报告名称"><div class="cell-strong">{{ r.title }}</div></td>
              <td data-label="关联批次">
                <div class="mono">{{ r.batch?.code }}</div>
                <div class="cell-sub">{{ r.batch?.product?.name }}</div>
              </td>
              <td data-label="检测机构"><span class="small">{{ r.lab }}</span></td>
              <td data-label="结论"><span class="pill" :class="r.conclusion === '合格' ? 'ok' : 'warn'"><span class="dot" />{{ r.conclusion }}</span></td>
              <td data-label="签发日期">{{ fmtDate(r.issuedAt) }}</td>
              <td data-label="操作" class="actions">
                <a v-if="r.fileUrl" :href="r.fileUrl" target="_blank" rel="noopener" class="btn btn-ghost btn-sm"><AppIcon name="file" />原件</a>
                <button v-if="access.canEdit" class="btn btn-ghost btn-sm" type="button" @click="openEdit(r)"><AppIcon name="edit" />编辑</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else class="empty-state"><h3>还没有检测报告</h3></div>
    </section>

    <AppModal v-if="access.canEdit" :open="modalOpen" :title="editingId ? '编辑检测报告' : '新增检测报告'" wide @close="modalOpen = false">
      <div class="form-grid">
        <div class="form-grid cols-2">
          <div class="field">
            <label>关联批次</label>
            <select v-model="form.batchId">
              <option v-for="b in batches" :key="b.id" :value="b.id">{{ b.code }} · {{ b.product?.name }}</option>
            </select>
          </div>
          <div class="field">
            <label>检验结论</label>
            <select v-model="form.conclusion"><option v-for="c in CONCLUSION_OPTIONS" :key="c" :value="c">{{ c }}</option></select>
          </div>
        </div>
        <div class="field"><label>报告名称 <span class="req">*</span></label><input v-model="form.title" type="text" /></div>
        <div class="form-grid cols-2">
          <div class="field"><label>检测机构 <span class="req">*</span></label><input v-model="form.lab" type="text" /></div>
          <div class="field"><label>签发日期</label><input v-model="form.issuedAt" type="date" /></div>
        </div>
        <div class="field"><label>依据标准</label><input v-model="form.standard" type="text" /></div>
        <div class="field"><label>结论说明</label><textarea v-model="form.summary" rows="2" /></div>
        <div class="field">
          <label>检测项目（每行：项目 | 要求 | 实测 | 结论）</label>
          <textarea v-model="form.itemsText" rows="4" />
        </div>
        <div class="field">
          <label>报告原件（PDF 或图片）</label>
          <input type="file" accept="image/*,.pdf" @change="onUploadFile" />
          <p v-if="form.fileUrl" class="help" style="color:var(--ok)">已上传：{{ form.fileUrl }}</p>
        </div>
      </div>
      <template #footer>
        <button class="btn btn-secondary" type="button" @click="modalOpen = false">取消</button>
        <button class="btn btn-primary" type="button" @click="save">保存报告</button>
      </template>
    </AppModal>
  </div>
</template>
