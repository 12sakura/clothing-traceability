<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { apiFetch } from '@/api/client';
import { fmtDateTime } from '@/utils/format';
import AppIcon from '@/components/AppIcon.vue';

const data = ref<any>(null);

onMounted(async () => {
  data.value = await apiFetch('/platform/stats');
});
</script>

<template>
  <div>
    <div class="page-head">
      <div>
        <h1>平台运营看板</h1>
        <p>汇总全平台入驻品牌、赋码配额、扫码活跃度与风险告警。</p>
      </div>
      <div class="head-actions">
        <router-link to="/platform/applications" class="btn btn-primary"><AppIcon name="check" />入驻审核</router-link>
      </div>
    </div>

    <template v-if="data">
      <div class="kpi-grid">
        <div class="kpi"><span class="lab">入驻品牌</span><span class="val">{{ data.brandCount }}<small>家</small></span><span class="sub">运行中 {{ data.activeBrands }} 家</span></div>
        <div class="kpi"><span class="lab">待审入驻</span><span class="val">{{ data.pendingApps }}<small>份</small></span><span class="sub">需运营人员审核</span></div>
        <div class="kpi"><span class="lab">全平台赋码</span><span class="val">{{ data.totalCodes }}<small>枚</small></span><span class="sub">累计扫码 {{ data.totalScans }} 次</span></div>
        <div class="kpi"><span class="lab">异地 / 申诉</span><span class="val">{{ data.crossRegionScans }}<small>次</small></span><span class="sub">待处理申诉 {{ data.pendingAppeals }} 件</span></div>
      </div>

      <div class="dash-grid">
        <section class="panel panel-tight">
          <div class="panel-head"><h3>待审核入驻申请</h3><router-link to="/platform/applications" class="row-link">全部</router-link></div>
          <div class="panel-body">
            <div v-if="data.recentApps?.length" class="mini-list">
              <div v-for="a in data.recentApps" :key="a.id" class="mini-row">
                <AppIcon name="tag" />
                <div class="mini-main">
                  <div class="mini-title">{{ a.brandName }}（前缀 {{ a.desiredPrefix }}）</div>
                  <div class="mini-sub">{{ a.contactName }} · {{ a.contactPhone }} · {{ fmtDateTime(a.createdAt) }}</div>
                </div>
                <span class="pill warn">待审核</span>
              </div>
            </div>
            <div v-else class="chart-empty">当前没有待审核申请。</div>
          </div>
        </section>

        <section class="panel panel-tight">
          <div class="panel-head"><h3>品牌空间概览</h3><router-link to="/platform/brands" class="row-link">管理</router-link></div>
          <div class="panel-body">
            <div v-if="data.topBrands?.length" class="mini-list">
              <div v-for="b in data.topBrands" :key="b.id" class="mini-row">
                <AppIcon name="factory" />
                <div class="mini-main">
                  <div class="mini-title">{{ b.name }} <span class="mono small">({{ b.codePrefix }})</span></div>
                  <div class="mini-sub">{{ b._count?.products || 0 }} 产品 · {{ b._count?.codes || 0 }} 码 · {{ b._count?.scans || 0 }} 扫码</div>
                </div>
                <span class="pill" :class="b.status === 'ACTIVE' ? 'ok' : 'bad'">{{ b.status === 'ACTIVE' ? '正常' : '已停用' }}</span>
              </div>
            </div>
          </div>
        </section>
      </div>
    </template>
  </div>
</template>
