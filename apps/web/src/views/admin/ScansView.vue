<script setup lang="ts">
import { useAuthStore } from '@/stores/auth';
const access = useAuthStore();
import { ref, onMounted } from 'vue';
import { LOGISTICS_LABELS, LogisticsType } from '@trace/shared';
import { apiFetch, downloadWithAuth } from '@/api/client';
import { useUiStore } from '@/stores/ui';
import { fmtDateTime } from '@/utils/format';
import AppIcon from '@/components/AppIcon.vue';

const ui = useUiStore();
import { useRoute } from 'vue-router';
const path = useRoute().path;
const tab = path === '/admin/logistics' ? 'logistics' : 'scans';
const risks = path === '/admin/risks';
const scans = ref<any[]>([]);
const total = ref(0);
const page = ref(1);
const pageSize = 15;
const filter = ref({ q: '', flag: risks ? 'cross' : '' });
const logistics = ref<any[]>([]);

async function loadScans() {
  const qs = new URLSearchParams({ page: String(page.value), pageSize: String(pageSize) });
  if (filter.value.q) qs.set('q', filter.value.q);
  if (filter.value.flag) qs.set('flag', filter.value.flag);
  const res = await apiFetch(`/admin/scans?${qs.toString()}`);
  scans.value = res.items;
  total.value = res.total;
}

async function loadLogistics() {
  logistics.value = await apiFetch('/admin/logistics');
}

async function exportScansCsv() {
  try {
    await downloadWithAuth('/admin/scans/export', 'scan-logs.csv');
    ui.toast('扫码日志已开始导出');
  } catch (err: any) {
    ui.toast(err.message || '导出失败', 'bad');
  }
}

onMounted(() => {
  if (tab === 'scans') loadScans();
  else loadLogistics();
});
</script>

<template>
  <div>
    <div class="page-head">
      <div>
        <h1>{{ risks ? '防窜货预警' : tab === 'scans' ? '消费者扫码记录' : '出入库记录' }}</h1>
        <p>实时记录消费者扫码与异地窜货告警，追踪仓库出入库与经销商签收记录。</p>
      </div>
      <div class="head-actions">
        <router-link v-if="access.canOperate && tab === 'logistics'" to="/ops" class="btn btn-primary"><AppIcon name="scan" />手机扫码作业</router-link>
        <button v-if="access.canResolve && tab === 'scans' && !risks" class="btn btn-secondary" type="button" @click="exportScansCsv"><AppIcon name="download" />导出 CSV</button>
      </div>
    </div>

    <div class="tab-pills" style="margin-bottom:14px">
      <router-link class="tab-pill" active-class="is-active" to="/admin/scans">消费者扫码</router-link>
      <router-link class="tab-pill" active-class="is-active" to="/admin/risks">异地预警</router-link>
      <router-link class="tab-pill" active-class="is-active" to="/admin/logistics">出入库记录</router-link>
    </div>

    <section v-if="tab === 'scans'" class="panel">
      <div class="toolbar">
        <div class="field grow">
          <label>搜索溯源码</label>
          <input v-model="filter.q" type="text" placeholder="输入溯源码" @keyup.enter="page = 1; loadScans()" />
        </div>
        <div v-if="!risks" class="field">
          <label>记录类型</label>
          <select v-model="filter.flag" @change="page = 1; loadScans()">
            <option value="">全部记录</option>
            <option value="cross">仅异地窜货告警</option>
          </select>
        </div>
        <button class="btn btn-secondary btn-sm" type="button" style="align-self:flex-end" @click="page = 1; loadScans()">筛选</button>
      </div>

      <div v-if="scans.length" class="table-wrap">
        <table class="dtable">
          <thead>
            <tr>
              <th>时间</th>
              <th>溯源码</th>
              <th>产品</th>
              <th>地点 / IP</th>
              <th>结果 / 风险</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="s in scans" :key="s.id">
              <td data-label="时间"><span class="mono small">{{ fmtDateTime(s.at) }}</span></td>
              <td data-label="溯源码"><span class="mono cell-code">{{ s.code }}</span></td>
              <td data-label="产品">{{ s.traceCode?.product?.name || '未知产品' }}</td>
              <td data-label="地点 / IP">
                <div>{{ s.city ? `${s.province || ''} · ${s.city}` : '未定位' }}</div>
                <div class="cell-sub mono">{{ s.ip || '—' }}</div>
              </td>
              <td data-label="结果 / 风险">
                <span v-if="s.isCrossRegion" class="pill warn"><span class="dot" />异地窜货</span>
                <span v-else class="pill ok"><span class="dot" />{{ s.result }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else class="empty-state"><h3>暂无扫码记录</h3></div>

      <div class="pager">
        <span class="pager-info">共 {{ total }} 条 · 第 {{ page }} / {{ Math.max(1, Math.ceil(total / pageSize)) }} 页</span>
        <div class="pager-btns">
          <button class="btn btn-secondary btn-sm" type="button" :disabled="page <= 1" @click="page--; loadScans()">上一页</button>
          <button class="btn btn-secondary btn-sm" type="button" :disabled="page >= Math.ceil(total / pageSize)" @click="page++; loadScans()">下一页</button>
        </div>
      </div>
    </section>

    <section v-else class="panel">
      <div v-if="logistics.length" class="table-wrap">
        <table class="dtable">
          <thead>
            <tr>
              <th>时间</th>
              <th>操作类型</th>
              <th>溯源码</th>
              <th>流向</th>
              <th>操作人</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="ev in logistics" :key="ev.id">
              <td data-label="时间"><span class="mono small">{{ fmtDateTime(ev.at) }}</span></td>
              <td data-label="操作类型"><span class="pill info">{{ LOGISTICS_LABELS[ev.type as LogisticsType] || ev.type }}</span></td>
              <td data-label="溯源码"><span class="mono cell-code">{{ ev.code }}</span></td>
              <td data-label="流向">{{ ev.fromLocation || '仓库' }} → {{ ev.toLocation || ev.dealer?.name || '—' }}</td>
              <td data-label="操作人">{{ ev.operatorName || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else class="empty-state"><h3>暂无出入库记录</h3><p v-if="access.canOperate">使用手机打开「手机扫码作业」即可扫码登记流向。</p></div>
    </section>
  </div>
</template>
