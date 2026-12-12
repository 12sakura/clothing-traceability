<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { BrandStatus, themeByKey } from '@trace/shared';
import { apiFetch } from '@/api/client';
import { useUiStore } from '@/stores/ui';
import AppIcon from '@/components/AppIcon.vue';
import AppModal from '@/components/AppModal.vue';

const ui = useUiStore();
const brands = ref<any[]>([]);
const plans = ref<any[]>([]);
const modalOpen = ref(false);
const createdInfo = ref<any>(null);
const form = ref({
  name: '',
  englishName: '',
  slug: '',
  codePrefix: '',
  planId: '',
  quotaCodes: 100000,
  quotaUsers: 10,
  adminUsername: '',
  adminPassword: 'Brand@2024',
});

async function load() {
  const [b, p] = await Promise.all([apiFetch('/platform/brands'), apiFetch('/platform/plans')]);
  brands.value = b;
  plans.value = p;
  if (!form.value.planId && p.length) form.value.planId = p[0].id;
}

async function createBrand() {
  try {
    const res = await apiFetch('/platform/brands', { method: 'POST', body: JSON.stringify(form.value) });
    createdInfo.value = res.initialAdmin;
    ui.toast(`品牌「${res.brand.name}」已开通`);
    await load();
  } catch (err: any) {
    ui.toast(err.message || '开通失败', 'bad');
  }
}

async function toggleStatus(b: any) {
  const next = b.status === BrandStatus.ACTIVE ? BrandStatus.SUSPENDED : BrandStatus.ACTIVE;
  await apiFetch(`/platform/brands/${b.id}`, { method: 'PATCH', body: JSON.stringify({ status: next }) });
  ui.toast(next === BrandStatus.ACTIVE ? '已启用品牌' : '已停用品牌');
  await load();
}

onMounted(load);
</script>

<template>
  <div>
    <div class="page-head">
      <div>
        <h1>入驻品牌管理</h1>
        <p>管理全平台入驻品牌、专属码前缀、赋码配额与启用状态。</p>
      </div>
      <div class="head-actions">
        <button class="btn btn-primary" type="button" @click="createdInfo = null; modalOpen = true"><AppIcon name="plus" />开通新品牌</button>
      </div>
    </div>

    <section class="panel">
      <div class="table-wrap">
        <table class="dtable">
          <thead>
            <tr>
              <th>品牌 / 标识</th>
              <th>码前缀</th>
              <th>消费端风格</th>
              <th>用量 / 配额</th>
              <th>状态</th>
              <th class="actions">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="b in brands" :key="b.id">
              <td data-label="品牌 / 标识">
                <div class="cell-strong">{{ b.name }}</div>
                <div class="cell-sub mono">/b/{{ b.slug }}</div>
              </td>
              <td data-label="码前缀" class="mono cell-code">{{ b.codePrefix }}</td>
              <td data-label="消费端风格"><span class="pill info">{{ themeByKey(b.theme).name }}</span></td>
              <td data-label="用量 / 配额">
                <div class="small">{{ b._count?.codes || 0 }} / {{ b.quotaCodes }} 码</div>
                <div class="cell-sub">{{ b._count?.users || 0 }} / {{ b.quotaUsers }} 账号</div>
              </td>
              <td data-label="状态">
                <span class="pill" :class="b.status === 'ACTIVE' ? 'ok' : 'bad'">{{ b.status === 'ACTIVE' ? '正常' : '已停用' }}</span>
              </td>
              <td data-label="操作" class="actions">
                <router-link :to="`/b/${b.slug}`" class="btn btn-ghost btn-sm"><AppIcon name="eye" />主页</router-link>
                <button class="btn btn-ghost btn-sm" type="button" @click="toggleStatus(b)">
                  {{ b.status === 'ACTIVE' ? '停用' : '启用' }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <AppModal :open="modalOpen" title="直接开通品牌空间" @close="modalOpen = false">
      <div class="form-grid">
        <div class="form-grid cols-2">
          <div class="field"><label>品牌名称 *</label><input v-model="form.name" type="text" /></div>
          <div class="field"><label>英文名</label><input v-model="form.englishName" type="text" /></div>
        </div>
        <div class="form-grid cols-2">
          <div class="field"><label>主页标识 (Slug) *</label><input v-model="form.slug" type="text" placeholder="小写字母" /></div>
          <div class="field"><label>码前缀 *</label><input v-model="form.codePrefix" type="text" placeholder="2~6位大写" /></div>
        </div>
        <div class="form-grid cols-2">
          <div class="field"><label>初始管理员账号</label><input v-model="form.adminUsername" type="text" placeholder="如 brand_admin" /></div>
          <div class="field"><label>初始密码</label><input v-model="form.adminPassword" type="text" /></div>
        </div>
        <div v-if="createdInfo" class="care">
          <strong>已创建品牌管理员账号：</strong> {{ createdInfo.username }} / {{ createdInfo.password }}
        </div>
      </div>
      <template #footer>
        <button class="btn btn-secondary" type="button" @click="modalOpen = false">关闭</button>
        <button class="btn btn-primary" type="button" @click="createBrand">确认开通</button>
      </template>
    </AppModal>
  </div>
</template>
