<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { LOGISTICS_LABELS, LogisticsType, normalizeCode } from '@trace/shared';
import { apiFetch } from '@/api/client';
import { useAuthStore } from '@/stores/auth';
import { useUiStore } from '@/stores/ui';
import AppIcon from '@/components/AppIcon.vue';
import ScannerModal from '@/components/ScannerModal.vue';

const router = useRouter();
const auth = useAuthStore();
const ui = useUiStore();

const type = ref<LogisticsType>(LogisticsType.OUTBOUND);
const dealerId = ref('');
const fromLocation = ref('品牌中心仓');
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

onMounted(loadDealers);
</script>

<template>
  <div class="ops-shell">
    <header class="ops-top">
      <div>
        <strong style="font-size:15px">手机扫码出入库</strong>
        <div style="font-size:12px;color:#9aa3ad">{{ auth.user?.brand?.name }} · {{ auth.user?.displayName }}</div>
      </div>
      <button class="btn btn-secondary btn-sm" type="button" @click="router.push('/admin/dashboard')">返回后台</button>
    </header>

    <main class="ops-body">
      <div class="ops-card">
        <label>作业类型</label>
        <div class="tab-pills">
          <button
            v-for="(label, k) in LOGISTICS_LABELS"
            :key="k"
            type="button"
            class="tab-pill"
            :class="{ 'is-active': type === k }"
            @click="type = k as LogisticsType"
          >{{ label }}</button>
        </div>
      </div>

      <div class="ops-card" style="display:grid;gap:12px">
        <div v-if="type === 'OUTBOUND' || type === 'RECEIVE'">
          <label>关联经销商 / 门店</label>
          <select v-model="dealerId">
            <option value="">不指定经销商</option>
            <option v-for="d in dealers" :key="d.id" :value="d.id">{{ d.name }}（{{ d.regions?.join('、') }}）</option>
          </select>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
          <div><label>发出地</label><input v-model="fromLocation" type="text" /></div>
          <div><label>目的地（可选）</label><input v-model="toLocation" type="text" placeholder="留空取经销商名" /></div>
        </div>
        <div><label>备注</label><input v-model="note" type="text" placeholder="如：物流单号 SF123456" /></div>
      </div>

      <div class="ops-card" style="display:grid;gap:12px">
        <button class="btn btn-primary btn-block" type="button" style="min-height:50px;font-size:15px" @click="scannerOpen = true">
          <AppIcon name="scan" />开启连续扫码（支持扫箱码自动展开）
        </button>
        <div class="query-row">
          <input v-model="manualCode" type="text" placeholder="或手工输入/扫码枪扫入溯源码" @keyup.enter="addCode(manualCode)" />
          <button class="btn btn-secondary" type="button" @click="addCode(manualCode)">加入</button>
        </div>
      </div>

      <div class="ops-card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
          <label style="margin:0">待提交队列（{{ queue.length }} 枚）</label>
          <button v-if="queue.length" type="button" class="row-link" style="color:#ff8a80" @click="queue = []">清空</button>
        </div>
        <div v-if="queue.length" class="ops-queue">
          <span v-for="c in queue" :key="c" class="ops-chip">
            {{ c }}
            <button type="button" aria-label="移除" @click="removeCode(c)">×</button>
          </span>
        </div>
        <p v-else style="font-size:13px;color:#8b939c;margin:0">扫码后件码或箱码将显示在此处，出库时未激活码会自动激活。</p>
      </div>

      <button class="btn btn-primary btn-block" type="button" style="min-height:50px;font-size:16px" :disabled="submitting || !queue.length" @click="submitBatch">
        {{ submitting ? '提交中…' : `确认提交 ${LOGISTICS_LABELS[type]}（${queue.length}）` }}
      </button>
    </main>

    <ScannerModal :open="scannerOpen" continuous @close="scannerOpen = false" @detected="addCode" />
  </div>
</template>
