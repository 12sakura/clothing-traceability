<script setup lang="ts">
import { useAuthStore } from '@/stores/auth';
const access = useAuthStore();
import { ref, onMounted } from 'vue';
import { useRoute } from 'vue-router';
import { CODE_STATUS_META, CodeKind, CodeStatus } from '@trace/shared';
import { apiFetch, downloadWithAuth } from '@/api/client';
import { useUiStore } from '@/stores/ui';
import { fmtDate } from '@/utils/format';
import QRCode from 'qrcode';
import AppIcon from '@/components/AppIcon.vue';
import AppModal from '@/components/AppModal.vue';

const route = useRoute();
const ui = useUiStore();

const tab = ref<'codes' | 'jobs'>('codes');
const codes = ref<any[]>([]);
const total = ref(0);
const page = ref(1);
const pageSize = 15;
const batches = ref<any[]>([]);
const jobs = ref<any[]>([]);

const filter = ref({
  q: String(route.query.q || ''),
  batchId: String(route.query.batchId || ''),
  status: '',
});

const genOpen = ref(false);
const genForm = ref({ batchId: '', kind: CodeKind.ITEM, quantity: 1, withPin: false });
const genLoading = ref(false);
const lastSamples = ref<any[]>([]);

const qrOpen = ref(false);
const qrData = ref<any>(null);

const bindOpen = ref(false);
const bindForm = ref({ cartonCode: '', itemCodesText: '' });

async function loadBatches() {
  batches.value = await apiFetch('/admin/batches');
  if (!genForm.value.batchId && batches.value.length) genForm.value.batchId = batches.value.find(b => b.id === filter.value.batchId)?.id || batches.value[0].id;
}

async function loadCodes() {
  const qs = new URLSearchParams({ page: String(page.value), pageSize: String(pageSize) });
  if (filter.value.q) qs.set('q', filter.value.q);
  if (filter.value.batchId) qs.set('batchId', filter.value.batchId);
  if (filter.value.status) qs.set('status', filter.value.status);
  const res = await apiFetch(`/admin/codes?${qs.toString()}`);
  codes.value = res.items;
  total.value = res.total;
}

async function loadJobs() {
  if (!access.canCode) return;
  jobs.value = await apiFetch('/admin/code-jobs');
}

async function generateJob() {
  if (!genForm.value.batchId) return ui.toast('请选择批次', 'bad');
  if (genForm.value.kind === CodeKind.ITEM && genForm.value.withPin && genForm.value.quantity > 10) return;
  genLoading.value = true;
  try {
    const res = await apiFetch('/admin/code-jobs', { method: 'POST', body: JSON.stringify(genForm.value) });
    lastSamples.value = res.previewSamples || [];
    ui.toast(`成功生成 ${res.job.createdCount} 枚溯源码`);
    await Promise.all([loadCodes(), loadJobs()]);
  } catch (err: any) {
    ui.toast(err.message || '生成失败', 'bad');
  } finally {
    genLoading.value = false;
  }
}

async function changeStatus(code: string, status: CodeStatus) {
  try {
    await apiFetch(`/admin/codes/${encodeURIComponent(code)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    ui.toast('状态已更新');
    await loadCodes();
  } catch (err: any) {
    ui.toast(err.message || '操作失败', 'bad');
  }
}

async function activateBatch() {
  if (!filter.value.batchId) return ui.toast('请先在筛选栏选择一个批次', 'bad');
  try {
    const res = await apiFetch('/admin/codes/batch-status', {
      method: 'POST',
      body: JSON.stringify({ batchId: filter.value.batchId, status: CodeStatus.ACTIVE }),
    });
    ui.toast(`已批量激活 ${res.updatedCount} 个码`);
    await loadCodes();
  } catch (err: any) {
    ui.toast(err.message || '操作失败', 'bad');
  }
}

async function openQr(code: string) {
  qrData.value = await apiFetch(`/admin/codes/${encodeURIComponent(code)}/qr`);
  qrOpen.value = true;
}

async function downloadQrPng() {
  if (!qrData.value) return;
  const dataUrl = await QRCode.toDataURL(qrData.value.url, { width: 420, margin: 2 });
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = `qr-${qrData.value.code}.png`;
  a.click();
  ui.toast('二维码 PNG 已下载');
}

async function exportJob(jobId: string, format: 'csv' | 'zip') {
  try {
    await downloadWithAuth(`/admin/code-jobs/${jobId}/export?format=${format}`, `codes-${jobId.slice(-6)}.${format}`);
    ui.toast('码包已开始下载');
  } catch (err: any) {
    ui.toast(err.message || '导出失败', 'bad');
  }
}

async function submitBindCarton() {
  const itemCodes = bindForm.value.itemCodesText.split(/[\n,\s]+/).map((s) => s.trim()).filter(Boolean);
  if (!bindForm.value.cartonCode || !itemCodes.length) {
    return ui.toast('请填写箱码和至少一个件码', 'bad');
  }
  try {
    const res = await apiFetch('/admin/codes/bind-carton', {
      method: 'POST',
      body: JSON.stringify({ cartonCode: bindForm.value.cartonCode, itemCodes }),
    });
    bindOpen.value = false;
    bindForm.value = { cartonCode: '', itemCodesText: '' };
    ui.toast(`已关联 ${res.boundCount} 个件码到箱码 ${res.cartonCode}`);
    await loadCodes();
  } catch (err: any) {
    ui.toast(err.message || '关联失败', 'bad');
  }
}

onMounted(async () => {
  await loadBatches();
  await Promise.all([loadCodes(), loadJobs()]);
});
</script>

<template>
  <div>
    <div class="page-head">
      <div>
        <h1>溯源码与码包</h1>
        <p>批量生成不可推测的随机件码/箱码与防伪校验码，导出印刷厂 CSV / ZIP 二维码包。</p>
      </div>
      <div v-if="access.canCode" class="head-actions">
        <button class="btn btn-secondary" type="button" @click="bindOpen = true">箱件关联</button>
        <button class="btn btn-primary" type="button" @click="lastSamples = []; genOpen = true"><AppIcon name="plus" />批量赋码</button>
      </div>
    </div>

    <div class="tab-pills" style="margin-bottom: 14px">
      <button type="button" class="tab-pill" :class="{ 'is-active': tab === 'codes' }" @click="tab = 'codes'">溯源码列表 ({{ total }})</button>
      <button v-if="access.canCode" type="button" class="tab-pill" :class="{ 'is-active': tab === 'jobs' }" @click="tab = 'jobs'; loadJobs()">赋码任务与码包导出 ({{ jobs.length }})</button>
    </div>

    <section v-if="tab === 'codes'" class="panel">
      <div class="toolbar">
        <div class="field grow">
          <label>搜索溯源码</label>
          <input v-model="filter.q" type="text" placeholder="输入完整或部分溯源码" @keyup.enter="page = 1; loadCodes()" />
        </div>
        <div class="field">
          <label>批次</label>
          <select v-model="filter.batchId" @change="page = 1; loadCodes()">
            <option value="">全部批次</option>
            <option v-for="b in batches" :key="b.id" :value="b.id">{{ b.code }}</option>
          </select>
        </div>
        <div class="field">
          <label>状态</label>
          <select v-model="filter.status" @change="page = 1; loadCodes()">
            <option value="">全部状态</option>
            <option v-for="(meta, k) in CODE_STATUS_META" :key="k" :value="k">{{ meta.label }}</option>
          </select>
        </div>
        <button class="btn btn-secondary btn-sm" type="button" style="align-self:flex-end" @click="page = 1; loadCodes()">筛选</button>
        <button v-if="access.canCode && filter.batchId" class="btn btn-primary btn-sm" type="button" style="align-self:flex-end" @click="activateBatch">激活本批次</button>
      </div>

      <div v-if="codes.length" class="table-wrap">
        <table class="dtable">
          <thead>
            <tr>
              <th>溯源码</th>
              <th>产品 / 批次</th>
              <th>类型</th>
              <th>状态</th>
              <th>扫码</th>
              <th>归属经销商</th>
              <th v-if="access.canCode" class="actions">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="c in codes" :key="c.id">
              <td data-label="溯源码"><span class="mono cell-code">{{ c.code }}</span></td>
              <td data-label="产品 / 批次">
                <div>{{ c.product?.name }}</div>
                <div class="cell-sub mono">{{ c.batch?.code }}</div>
              </td>
              <td data-label="类型"><span class="pill neutral">{{ c.kind === 'CARTON' ? '箱码' : '件码' }}</span></td>
              <td data-label="状态">
                <span class="pill" :class="CODE_STATUS_META[c.status as CodeStatus]?.tone">
                  <span class="dot" />{{ CODE_STATUS_META[c.status as CodeStatus]?.label }}
                </span>
              </td>
              <td data-label="扫码"><span class="num">{{ c._count?.scans || 0 }}</span></td>
              <td data-label="归属经销商"><span class="small">{{ c.dealer?.name || '—' }}</span></td>
              <td v-if="access.canCode" data-label="操作" class="actions">
                <button v-if="access.canCode" class="btn btn-ghost btn-sm" type="button" @click="openQr(c.code)"><AppIcon name="qr" />二维码</button>
                <button v-if="access.canCode && (c.status === 'UNACTIVATED' || c.status === 'FROZEN')" class="btn btn-ghost btn-sm" type="button" @click="changeStatus(c.code, CodeStatus.ACTIVE)">激活</button>
                <button v-if="access.canCode && (c.status === 'ACTIVE')" class="btn btn-ghost btn-sm" type="button" @click="changeStatus(c.code, CodeStatus.FROZEN)">冻结</button>
                <button v-if="access.canCode && (c.status !== 'VOID')" class="btn btn-ghost btn-sm" type="button" @click="changeStatus(c.code, CodeStatus.VOID)">作废</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else class="empty-state"><h3>暂无符合条件的溯源码</h3></div>

      <div class="pager">
        <span class="pager-info">共 {{ total }} 个码 · 第 {{ page }} / {{ Math.max(1, Math.ceil(total / pageSize)) }} 页</span>
        <div class="pager-btns">
          <button class="btn btn-secondary btn-sm" type="button" :disabled="page <= 1" @click="page--; loadCodes()">上一页</button>
          <button class="btn btn-secondary btn-sm" type="button" :disabled="page >= Math.ceil(total / pageSize)" @click="page++; loadCodes()">下一页</button>
        </div>
      </div>
    </section>

    <section v-else class="panel">
      <div v-if="jobs.length" class="table-wrap">
        <table class="dtable">
          <thead>
            <tr>
              <th>批次 / 产品</th>
              <th>类型</th>
              <th>生成数量</th>
              <th>防伪码</th>
              <th>创建时间</th>
              <th class="actions">印刷厂码包导出</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="j in jobs" :key="j.id">
              <td data-label="批次 / 产品"><div class="mono cell-strong">{{ j.batch?.code }}</div><div class="cell-sub">{{ j.batch?.product?.name }}</div></td>
              <td data-label="类型">{{ j.kind === 'CARTON' ? '箱码' : '件码' }}</td>
              <td data-label="生成数量"><span class="num">{{ j.createdCount }}</span></td>
              <td data-label="防伪码">{{ j.withPin ? '已生成' : '无' }}</td>
              <td data-label="创建时间">{{ fmtDate(j.createdAt) }}</td>
              <td data-label="码包导出" class="actions">
                <button class="btn btn-secondary btn-sm" type="button" @click="exportJob(j.id, 'csv')"><AppIcon name="download" />CSV</button>
                <button class="btn btn-secondary btn-sm" type="button" @click="exportJob(j.id, 'zip')"><AppIcon name="qr" />ZIP(PNG)</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else class="empty-state"><h3>暂无批量赋码任务</h3></div>
    </section>

    <!-- Batch Generate Modal -->
    <AppModal v-if="access.canCode" :open="genOpen" title="批量赋码" sub="生成不可推测的随机溯源码与防伪校验码" @close="genOpen = false">
      <div class="form-grid">
        <div class="field">
          <label>选择批次</label>
          <select v-model="genForm.batchId">
            <option v-for="b in batches" :key="b.id" :value="b.id">{{ b.code }} · {{ b.product?.name }}</option>
          </select>
        </div>
        <div class="form-grid cols-2">
          <div class="field">
            <label>码类型</label>
            <select v-model="genForm.kind">
              <option :value="CodeKind.ITEM">件码（每件一个）</option>
              <option :value="CodeKind.CARTON">箱码（每箱一个）</option>
            </select>
          </div>
          <div class="field">
            <label>生成数量 (1 ~ 50000)</label>
            <input v-model.number="genForm.quantity" type="number" min="1" max="50000" />
          </div>
        </div>
        <div v-if="genForm.kind === CodeKind.ITEM" class="checkbox-row">
          <input id="gen-pin" v-model="genForm.withPin" type="checkbox" />
          <label for="gen-pin">同时生成 4 位涂层防伪校验码（防吊牌复制）</label>
        </div>
        <p v-if="genForm.kind === CodeKind.ITEM && genForm.withPin && genForm.quantity > 10" class="field-error">仅能显示前 10 枚防伪码。请减少数量或取消防伪码选项。</p>
        <div v-if="lastSamples.length" class="care">
          <strong>最新生成示例（防伪码仅显示一次，请及时保存）：</strong>
          <div v-for="s in lastSamples" :key="s.code" class="mono small">{{ s.code }} {{ s.pin ? `| 防伪码: ${s.pin}` : '' }}</div>
        </div>
      </div>
      <template #footer>
        <button class="btn btn-secondary" type="button" @click="genOpen = false">关闭</button>
        <button class="btn btn-primary" type="button" :disabled="genLoading || (genForm.kind === CodeKind.ITEM && genForm.withPin && genForm.quantity > 10)" @click="generateJob">
          {{ genLoading ? '生成中…' : '立即生成' }}
        </button>
      </template>
    </AppModal>

    <!-- Carton Binding Modal -->
    <AppModal v-if="access.canCode" :open="bindOpen" title="箱件关联" sub="将多个件码绑定到指定箱码，出库扫箱码即可批量同步流向" @close="bindOpen = false">
      <div class="form-grid">
        <div class="field"><label>箱码</label><input v-model="bindForm.cartonCode" type="text" placeholder="如 CZ-CTN-B2401-01" /></div>
        <div class="field"><label>件码列表（每行一个或逗号分隔）</label><textarea v-model="bindForm.itemCodesText" rows="4" /></div>
      </div>
      <template #footer>
        <button class="btn btn-secondary" type="button" @click="bindOpen = false">取消</button>
        <button class="btn btn-primary" type="button" @click="submitBindCarton">确认关联</button>
      </template>
    </AppModal>

    <!-- QR Preview Modal -->
    <AppModal v-if="access.canCode" :open="qrOpen" title="溯源码二维码" sub="扫码后直达消费者验真页面" @close="qrOpen = false">
      <div v-if="qrData" class="qr-box">
        <div class="qr-frame" v-html="qrData.svg" />
        <div class="qr-code-text">{{ qrData.code }}</div>
        <div class="qr-note">{{ qrData.productName }} · 批次 {{ qrData.batchCode }}<br />直达链接：{{ qrData.url }}</div>
      </div>
      <template #footer>
        <button class="btn btn-secondary" type="button" @click="qrOpen = false">关闭</button>
        <button class="btn btn-primary" type="button" @click="downloadQrPng"><AppIcon name="download" />下载 PNG</button>
      </template>
    </AppModal>
  </div>
</template>
