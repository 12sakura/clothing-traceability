<script setup lang="ts">
import { ref, watch } from 'vue';
import { CODE_STATUS_META, type CodeStatus } from '@trace/shared';
import { apiFetch } from '@/api/client';

const props = defineProps<{ brands: any[]; version: number }>();
defineEmits<{ choose: [id: string, code: string] }>();
const q = ref('');
const brand = ref('');
const page = ref(1);
const total = ref(0);
const items = ref<any[]>([]);
const loading = ref(false);
const error = ref('');
let generation = 0;
async function load(next = 1) {
  const current = ++generation;
  page.value = next;
  loading.value = true;
  error.value = '';
  const params = new URLSearchParams({ brandId: brand.value, q: q.value.trim(), page: String(next) });
  try {
    const res = await apiFetch('/platform/codes?' + params);
    if (current !== generation) return;
    total.value = res.total;
    items.value = res.items;
  } catch (e: any) { if (current === generation) error.value = e.message; }
  finally { if (current === generation) loading.value = false; }
}
watch(() => props.version, () => load(), { immediate: true });
</script>

<template>
  <section class="panel" style="margin-bottom:20px">
    <div class="panel-head"><h2>溯源码明细 · {{ total.toLocaleString() }} 枚</h2></div>
    <form class="toolbar" @submit.prevent="load()">
      <label class="field grow">品牌<select v-model="brand" @change="load()">
        <option value="">全部品牌</option>
        <option v-for="b in brands" :key="b.id" :value="b.id">{{ b.isSelfOperated ? '自营 · ' : '' }}{{ b.name }}</option>
      </select></label>
      <label class="field grow">溯源码<input type="search" v-model="q" placeholder="输入完整或部分码值" /></label>
      <button class="btn btn-secondary" style="align-self:end">查询</button>
    </form>
    <p v-if="error || loading || !items.length" class="chart-empty">{{ error || (loading ? '查询中…' : '暂无匹配的溯源码') }}</p>
    <div v-else class="table-wrap">
      <table class="dtable">
        <thead><tr><th>溯源码</th><th>所属品牌</th><th>产品 / 批次</th><th>状态</th><th>扫码次数</th><th class="actions">操作</th></tr></thead>
        <tbody><tr v-for="row in items" :key="row.code">
          <td data-label="溯源码"><span class="mono">{{ row.code }}</span><div class="cell-sub">{{ row.kind === 'ITEM' ? '件码' : '箱码' }}</div></td>
          <td data-label="所属品牌">{{ row.brand.name }} <span v-if="row.brand.isSelfOperated" class="pill ok">自营</span></td>
          <td data-label="产品 / 批次">{{ row.product.name }}<div class="cell-sub">{{ row.batch.code }}</div></td>
          <td data-label="状态"><span class="pill" :class="CODE_STATUS_META[row.status as CodeStatus].tone">{{ CODE_STATUS_META[row.status as CodeStatus].label }}</span></td>
          <td data-label="扫码次数">{{ row._count.scans }}</td>
          <td data-label="操作" class="actions"><button class="btn btn-secondary btn-sm" @click="$emit('choose', row.brandId, row.code)">管理此码</button></td>
        </tr></tbody>
      </table>
      <div v-if="total > 20" class="toolbar" style="justify-content:center">
        <button class="btn btn-secondary btn-sm" :disabled="page <= 1" @click="load(page - 1)">上一页</button>
        {{ page }} / {{ Math.ceil(total / 20) }}
        <button class="btn btn-secondary btn-sm" :disabled="page * 20 >= total" @click="load(page + 1)">下一页</button>
      </div>
    </div>
  </section>
</template>
