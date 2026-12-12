<script setup lang="ts">
import { useAuthStore } from '@/stores/auth';
const access = useAuthStore();
import { ref, computed, onMounted } from 'vue';
import { apiFetch } from '@/api/client';
import { fmtDate, fmtDateTime } from '@/utils/format';
import { APPEAL_STATUS_META, AppealStatus } from '@trace/shared';
import QuickCreate from '@/views/platform/QuickCreate.vue';
import AppIcon from '@/components/AppIcon.vue';

const loading = ref(true);
const data = ref<any>(null);

async function load() {
  loading.value = true;
  try {
    data.value = await apiFetch('/admin/dashboard');
  } finally {
    loading.value = false;
  }
}

const trendTotal = computed(() => (data.value?.trend || []).reduce((s: number, d: any) => s + d.count, 0));
const maxTrend = computed(() => Math.max(4, ...(data.value?.trend || []).map((d: any) => d.count)));
const maxProv = computed(() => Math.max(1, ...(data.value?.provinces || []).map((p: any) => p.count)));

onMounted(load);
</script>

<template>
  <div>
    <div class="page-head">
      <div>
        <h1>{{ access.user?.delegated ? '代管工作台' : access.isSuper ? '自营工作台' : '品牌工作台' }}</h1>
        <p>{{ access.user?.brand?.name }} · {{ fmtDate(new Date()) }}</p>
      </div>
      <div class="head-actions">
        <QuickCreate v-if="access.isSuper && access.user?.brand?.isSelfOperated" @changed="load" />
        <router-link v-if="!access.isSuper || access.user?.delegated" to="/admin/codes" class="btn btn-primary"><AppIcon name="qr" />溯源码</router-link>
      </div>
    </div>

    <div v-if="loading" class="panel panel-pad"><div class="empty-state"><h3>加载统计数据中…</h3></div></div>

    <template v-else-if="data">
      <div class="kpi-grid">
        <div class="kpi">
          <router-link class="lab" to="/admin/codes">累计赋码 ›</router-link>
          <span class="val">{{ data.kpis.totalCodes }}<small>个</small></span>
          <span class="sub">已激活 {{ data.kpis.activeCodes }} 个</span>
        </div>
        <div class="kpi">
          <router-link class="lab" to="/admin/scans">累计扫码 ›</router-link>
          <span class="val">{{ data.kpis.totalScans }}<small>次</small></span>
          <span class="sub">近 7 日 {{ data.kpis.scans7d }} 次</span>
        </div>
        <div class="kpi">
          <router-link class="lab" to="/admin/risks">异常码 / 窜货 ›</router-link>
          <span class="val">{{ data.kpis.badCodes }}<small>个</small></span>
          <span class="sub" :class="{ warn: data.kpis.crossRegionScans > 0 }">异地扫码 {{ data.kpis.crossRegionScans }} 次</span>
        </div>
        <div class="kpi">
          <span class="lab">待处理申诉</span>
          <span class="val">{{ data.kpis.pendingAppeals }}<small>件</small></span>
          <span class="sub">含待处理与处理中</span>
        </div>
      </div>

      <div class="dash-grid">
        <section class="panel panel-tight">
          <div class="panel-head">
            <h2>近 14 日扫码趋势</h2>
            <span class="sub">共 {{ trendTotal }} 次</span>
          </div>
          <div class="panel-body">
            <div class="chart-wrap">
              <svg v-if="trendTotal > 0" viewBox="0 0 560 210" role="img" aria-label="近14日扫码趋势">
                <g v-for="i in 5" :key="i">
                  <line
                    x1="34"
                    :y1="16 + 160 - (160 * (i - 1)) / 4"
                    x2="546"
                    :y2="16 + 160 - (160 * (i - 1)) / 4"
                    stroke="#e1e5e8"
                  />
                  <text
                    x="26"
                    :y="16 + 160 - (160 * (i - 1)) / 4 + 3.5"
                    text-anchor="end"
                    font-size="10"
                    fill="#767e88"
                  >{{ Math.round((maxTrend * (i - 1)) / 4) }}</text>
                </g>
                <g v-for="(d, idx) in data.trend" :key="d.label">
                  <rect
                    :x="(34 + idx * (512 / data.trend.length) + 8).toFixed(1)"
                    :y="(176 - (d.count / maxTrend) * 160).toFixed(1)"
                    width="20"
                    :height="((d.count / maxTrend) * 160).toFixed(1)"
                    rx="1.5"
                    :fill="idx === data.trend.length - 1 ? '#b0201f' : '#242a30'"
                  >
                    <title>{{ d.label }}：{{ d.count }} 次</title>
                  </rect>
                  <text
                    v-if="idx % 2 === 0"
                    :x="(34 + idx * (512 / data.trend.length) + 18).toFixed(1)"
                    y="198"
                    text-anchor="middle"
                    font-size="10"
                    fill="#767e88"
                  >{{ d.label }}</text>
                </g>
                <line x1="34" y1="176" x2="546" y2="176" stroke="#b7bec8" />
              </svg>
              <div v-else class="chart-empty">近 14 日暂无扫码记录。</div>
            </div>
          </div>
        </section>

        <section class="panel panel-tight">
          <div class="panel-head">
            <h3>扫码地域分布（省级）</h3>
            <span class="sub">Top 10</span>
          </div>
          <div class="panel-body">
            <div v-if="data.provinces.length" class="prov-bars">
              <div v-for="p in data.provinces" :key="p.province" class="prov-row">
                <span>{{ p.province }}</span>
                <div class="prov-track">
                  <div class="prov-fill" :style="{ width: `${Math.max(8, (p.count / maxProv) * 100)}%` }" />
                </div>
                <span class="mono" style="text-align:right">{{ p.count }}</span>
              </div>
            </div>
            <div v-else class="chart-empty">暂无带地区信息的扫码记录。</div>
          </div>
        </section>
      </div>

      <div class="dash-grid">
        <section class="panel panel-tight">
          <div class="panel-head">
            <h3>最新扫码</h3>
            <router-link to="/admin/scans" class="row-link">全部</router-link>
          </div>
          <div class="panel-body">
            <div v-if="data.recentScans.length" class="mini-list">
              <div v-for="s in data.recentScans" :key="s.id" class="mini-row">
                <AppIcon name="scan" />
                <div class="mini-main">
                  <div class="mini-title">{{ s.productName }}</div>
                  <div class="mini-sub mono">{{ s.code }} · {{ fmtDateTime(s.at) }}</div>
                </div>
                <span v-if="s.isCrossRegion" class="pill warn"><span class="dot" />异地</span>
              </div>
            </div>
            <div v-else class="chart-empty">暂无扫码记录。</div>
          </div>
        </section>

        <section v-if="access.canResolve" class="panel panel-tight">
          <div class="panel-head">
            <h3>待处理申诉</h3>
            <router-link to="/admin/appeals" class="row-link">去处理</router-link>
          </div>
          <div class="panel-body">
            <div v-if="data.openAppeals.length" class="mini-list">
              <div v-for="a in data.openAppeals" :key="a.id" class="mini-row">
                <AppIcon name="message" />
                <div class="mini-main">
                  <div class="mini-title">{{ a.type }}</div>
                  <div class="mini-sub mono">{{ a.code }} · {{ fmtDateTime(a.createdAt) }}</div>
                </div>
                <span class="pill" :class="APPEAL_STATUS_META[a.status as AppealStatus]?.tone">
                  <span class="dot" />{{ APPEAL_STATUS_META[a.status as AppealStatus]?.label }}
                </span>
              </div>
            </div>
            <div v-else class="chart-empty">当前没有待处理申诉。</div>
          </div>
        </section>
      </div>
    </template>
  </div>
</template>
