<script setup lang="ts">
import { ref, onMounted, watch, onUnmounted } from 'vue';
import { onBeforeRouteLeave } from 'vue-router';
import { LOGISTICS_LABELS, LogisticsType, normalizeCode } from '@trace/shared';
import { apiFetch } from '@/api/client';
import { useAuthStore } from '@/stores/auth';
import { useUiStore } from '@/stores/ui';
import AppIcon from '@/components/AppIcon.vue';
import ScannerModal from '@/components/ScannerModal.vue';


const auth = useAuthStore();
const ui = useUiStore();

const store = auth.user?.role === 'DEALER_USER';
const actions = store ? { RECEIVE: LOGISTICS_LABELS.RECEIVE, RETURN: LOGISTICS_LABELS.RETURN } : LOGISTICS_LABELS;
const type = ref<LogisticsType>(store ? LogisticsType.RECEIVE : LogisticsType.OUTBOUND);
const full = ref(false);
const dealerId = ref('');
const fromLocation = ref(store ? '' : '品牌中心仓');
const toLocation = ref('');
const note = ref('');
const manualCode = ref('');
const queue = ref<string[]>([]);
const dealers = ref<any[]>([]);
const scannerOpen = ref(false);
const submitting = ref(false);

async function loadDealers() {
  try {
    dealers.value = await apiFetch('/admin/dealers');
  } catch {
    dealers.value = [];
  }
}

function addCode(raw: string) {
  const c = normalizeCode(raw);
  if (!c) return;
  if (!queue.value.includes(c)) {
    queue.value.unshift(c);
    ui.toast(`已扫入 ${c}`);
  }
  manualCode.value = '';
}

function removeCode(c: string) {
  queue.value = queue.value.filter((x) => x !== c);
}

async function submitBatch() {
  if (!queue.value.length) return ui.toast('请先扫入至少一个件码或箱码', 'bad');
  submitting.value = true;
  try {
    const res = await apiFetch('/ops/logistics', {
      method: 'POST',
      body: JSON.stringify({
        codes: queue.value,
        type: type.value,
        dealerId: dealerId.value || undefined,
        fromLocation: fromLocation.value,
        toLocation: toLocation.value || undefined,
        note: note.value || undefined,
        autoActivate: true,
      }),
    });
    ui.toast(`已登记 ${res.processedCount} 条流向（含箱码展开 ${res.expandedFromCartons} 件）`);
    queue.value = [];
  } catch (err: any) {
    ui.toast(err.message || '提交失败', 'bad');
  } finally {
    submitting.value = false;
  }
}

watch(() => queue.value.length, n => { auth.pendingOps = n; });
onBeforeRouteLeave(() => {
  if (!auth.pendingOps || !auth.current) return true;
  if (!confirm('离开会清空待提交的扫码队列，继续吗？')) return false;
  auth.pendingOps = 0;
  return true;
});
onUnmounted(() => { auth.pendingOps = 0; });
onMounted(() => { if (!store) loadDealers(); });
</script>

<template>
  <div class="ops-shell" :class="{ expanded: full }">
    <header class="page-head">
      <div>
        <h1>{{ store ? auth.user?.dealer?.name : '扫码作业' }}</h1>
        <p>{{ auth.user?.brand?.name }} · {{ auth.user?.displayName }}</p>
      </div>
      <button class="btn btn-secondary btn-sm" type="button" @click="full = !full">{{ full ? '退出全屏' : '全屏作业' }}</button>
    </header>

    <main class="ops-body">
      <div class="panel panel-pad">
        <div class="field-label">作业类型</div>
        <div class="tab-pills">
          <button
            v-for="(label, k) in actions"
            :key="k"
            type="button"
            class="tab-pill"
            :class="{ 'is-active': type === k }"
            @click="type = k as LogisticsType"
          >{{ label }}</button>
        </div>
      </div>

      <div class="panel panel-pad form-grid">
        <div class="field" v-if="!store && (type === 'OUTBOUND' || type === 'RECEIVE')">
          <label>关联经销商 / 门店</label>
          <select v-model="dealerId">
            <option value="">不指定经销商</option>
            <option v-for="d in dealers" :key="d.id" :value="d.id">{{ d.name }}（{{ d.regions?.join('、') }}）</option>
          </select>
        </div>
        <div class="cols-2">
          <div class="field"><label>发出地</label><input v-model="fromLocation" type="text" /></div>
          <div class="field"><label>目的地（可选）</label><input v-model="toLocation" type="text" placeholder="留空取经销商名" /></div>
        </div>
        <div class="field"><label>备注</label><input v-model="note" type="text" placeholder="如：物流单号 SF123456" /></div>
      </div>

      <div class="panel panel-pad form-grid">
        <button class="btn btn-primary btn-block" type="button" style="min-height:50px;font-size:15px" @click="scannerOpen = true">
          <AppIcon name="scan" />开启连续扫码（支持扫箱码自动展开）
        </button>
        <div class="query-row">
          <input v-model="manualCode" type="text" placeholder="或手工输入/扫码枪扫入溯源码" @keyup.enter="addCode(manualCode)" />
          <button class="btn btn-secondary" type="button" @click="addCode(manualCode)">加入</button>
        </div>
      </div>

      <div class="panel panel-pad">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
          <span class="field-label">待提交队列（{{ queue.length }} 枚）</span>
          <button v-if="queue.length" type="button" class="row-link" style="color:var(--bad)" @click="queue = []">清空</button>
        </div>
        <div v-if="queue.length" class="ops-queue">
          <span v-for="c in queue" :key="c" class="ops-chip">
            {{ c }}
            <button type="button" aria-label="移除" @click="removeCode(c)">×</button>
          </span>
        </div>
        <p v-else class="help">{{ store ? '请扫描分配给本店的件码或箱码。' : '扫码后件码或箱码将显示在此处，出库时未激活码会自动激活。' }}</p>
      </div>

      <button class="btn btn-primary btn-block" type="button" style="min-height:50px;font-size:16px" :disabled="submitting || !queue.length" @click="submitBatch">
        {{ submitting ? '提交中…' : `确认提交 ${LOGISTICS_LABELS[type]}（${queue.length}）` }}
      </button>
    </main>

    <ScannerModal :open="scannerOpen" continuous @close="scannerOpen = false" @detected="addCode" />
  </div>
</template>
<style scoped>
.ops-shell.expanded {
  position: fixed;
  inset: 0;
  z-index: 120;
  overflow: auto;
  background: var(--bg);
  color: var(--ink);
  padding: max(20px, env(safe-area-inset-top)) 16px max(24px, env(safe-area-inset-bottom));
}
.ops-shell .page-head, .ops-body { max-width: 760px; margin-inline: auto }
.ops-body { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px }
.ops-body .tab-pills { margin-top: 10px; flex-wrap: wrap; padding-bottom: 0 }
.ops-body .field, .ops-body select { min-width: 0 }
@media (max-width: 520px) {
  .ops-body .tab-pill { flex: 1 1 42% }
  .ops-body .panel-pad { padding: 14px }
}
</style>
