<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { apiFetch } from '@/api/client';

const metrics: Record<string, string> = {
  products: '在用产品', batches: '生产批次', codes: '累计赋码', reports: '检测报告',
  dealers: '经销商', appeals: '待处理申诉', logisticsEvents: '出入库记录', scans: '扫码次数', risks: '异地扫码',
};
const key = ref('products');
const label = computed(() => metrics[key.value]);
const brands = ref<any[]>([]);
const q = ref('');
const error = ref('');
const loading = ref(true);
const rows = computed(() => brands.value.filter(b => (b.name + b.codePrefix).toLowerCase().includes(q.value.trim().toLowerCase()))
  .sort((a, b) => b.totals[key.value] - a.totals[key.value]));
const total = computed(() => rows.value.reduce((n, b) => n + b.totals[key.value], 0));
function status(b: any) {
  if (b.status !== 'ACTIVE') return '已停用';
  if (b.expiresAt && Date.parse(b.expiresAt) <= Date.now()) return '已到期';
  return '';
}
async function load() {
  try { brands.value = await apiFetch('/platform/overview'); }
  catch (e: any) { error.value = e.message; }
  finally { loading.value = false; }
}
onMounted(load);
</script>

<template>
  <section class="panel">
    <div class="panel-head" style="flex-wrap:wrap;gap:12px">
      <h2>{{ rows.length }} 家品牌 · {{ label }} {{ total.toLocaleString() }}</h2>
      <input type="search" v-model="q" aria-label="筛选品牌" placeholder="搜索品牌或码前缀" style="max-width:280px;min-height:42px" />
    </div>
    <div class="panel-body"><select aria-label="品牌统计指标" v-model="key">
      <option v-for="(name, field) in metrics" :key="field" :value="field">{{ name }}</option>
    </select></div>
    <div v-if="rows.length" class="table-wrap">
      <table class="dtable">
        <thead><tr><th>品牌</th><th>{{ label }}</th><th>占比</th><th class="actions">状态</th></tr></thead>
        <tbody><tr v-for="b in rows" :key="b.id">
          <td data-label="品牌"><strong>{{ b.name }}</strong> <span v-if="b.isSelfOperated" class="pill ok">自营</span> <span class="cell-sub">{{ b.codePrefix }}</span></td>
          <td :data-label="label" class="mono">{{ b.totals[key].toLocaleString() }}</td>
          <td data-label="占比"><div class="ratio"><span :style="{ width: (100*b.totals[key]/(total || 1)) + '%' }" /></div>
            {{ (100*b.totals[key]/(total || 1)).toFixed(1) }}%</td>
          <td class="actions" data-label="状态">
            <span v-if="status(b)" class="pill bad">{{ status(b) }}</span>
            <span v-else class="pill ok">正常</span>
          </td>
        </tr></tbody>
      </table>
    </div>
    <div v-else class="chart-empty">{{ error || (loading ? '加载中…' : '未找到品牌') }}</div>
  </section>
</template>
<style scoped>
.ratio { display:inline-block;vertical-align:middle;width:min(12vw,148px);background:var(--line);height:6px;border-radius:4px;margin-right:12px;overflow:hidden }
.ratio span { display:block;background:var(--forest);height:100% }
</style>
