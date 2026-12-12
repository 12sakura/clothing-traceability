<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { LOGISTICS_LABELS, type LogisticsType } from '@trace/shared';
import { useAuthStore } from '@/stores/auth';
import { apiFetch } from '@/api/client';
import { fmtDateTime } from '@/utils/format';
const auth = useAuthStore();
const entries = ref<any[]>([]);
const total = ref(0);
const error = ref('');
onMounted(async () => {
  try {
    const [codes, events] = await Promise.all([apiFetch('/admin/codes?pageSize=1'), apiFetch('/admin/logistics')]);
    total.value = codes.total;
    entries.value = events;
  } catch (e: any) { error.value = e.message; }
});
</script>
<template>
  <div class="page-head">
    <div><h1>{{ auth.user?.dealer?.name }}</h1><p>{{ auth.user?.brand?.name }} · 当前关联 {{ total }} 枚溯源码</p></div>
    <router-link class="btn btn-primary" to="/ops">扫码收货 / 退货</router-link>
  </div>
  <section class="panel panel-pad">
    <h2>本店最近流向</h2>
    <p v-if="!entries.length" class="chart-empty">{{ error || '暂无流向记录' }}</p>
    <div class="mini-list">
      <div v-for="e in entries" :key="e.id" class="mini-row">
        <div class="mini-main"><strong>{{ e.code }}</strong><div class="mini-sub">{{ fmtDateTime(e.at) }}</div></div>
        <span>{{ LOGISTICS_LABELS[e.type as LogisticsType] }}</span>
      </div>
    </div>
  </section>
</template>
