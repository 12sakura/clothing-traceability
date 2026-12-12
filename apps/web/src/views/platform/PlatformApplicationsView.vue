<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { apiFetch } from '@/api/client';
import { useUiStore } from '@/stores/ui';
import { fmtDateTime } from '@/utils/format';
import AppModal from '@/components/AppModal.vue';

const ui = useUiStore();
const apps = ref<any[]>([]);
const modalOpen = ref(false);
const active = ref<any>(null);
const reviewNote = ref('');
const adminUsername = ref('');
const adminPassword = ref('');
const resultCreds = ref<any>(null);

async function load() {
  apps.value = await apiFetch('/platform/applications');
}

function openReview(a: any) {
  active.value = a;
  reviewNote.value = '';
  adminUsername.value = `${a.desiredSlug}_admin`;
  adminPassword.value = '';
  resultCreds.value = null;
  modalOpen.value = true;
}

async function submitReview(approve: boolean) {
  if (!active.value) return;
  try {
    const res = await apiFetch(`/platform/applications/${active.value.id}/review`, {
      method: 'POST',
      body: JSON.stringify({
        approve,
        reviewNote: reviewNote.value,
        adminUsername: adminUsername.value,
        adminPassword: adminPassword.value,
      }),
    });
    if (approve && res.initialAdmin) {
      resultCreds.value = res.initialAdmin;
      adminPassword.value = '';
      ui.toast('审核通过，已自动开通品牌空间');
    } else {
      modalOpen.value = false;
      ui.toast('已驳回入驻申请');
    }
    await load();
  } catch (err: any) {
    ui.toast(err.message || '操作失败', 'bad');
  }
}

onMounted(load);
</script>

<template>
  <div>
    <div class="page-head">
      <div>
        <h1>品牌入驻审核</h1>
        <p>审核外部提交的品牌入驻资料，通过后自动开通品牌空间、专属码前缀与管理员账号。</p>
      </div>
    </div>

    <section class="panel">
      <div v-if="apps.length" class="table-wrap">
        <table class="dtable">
          <thead>
            <tr>
              <th>申请时间</th>
              <th>品牌 / 前缀</th>
              <th>联系人</th>
              <th>状态</th>
              <th class="actions">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="a in apps" :key="a.id">
              <td data-label="申请时间" class="mono small">{{ fmtDateTime(a.createdAt) }}</td>
              <td data-label="品牌 / 前缀">
                <div class="cell-strong">{{ a.brandName }}</div>
                <div class="cell-sub mono">/b/{{ a.desiredSlug }} · 前缀 {{ a.desiredPrefix }}</div>
              </td>
              <td data-label="联系人">{{ a.contactName }} · {{ a.contactPhone }}</td>
              <td data-label="状态">
                <span class="pill" :class="a.status === 'APPROVED' ? 'ok' : a.status === 'REJECTED' ? 'bad' : 'warn'">
                  {{ a.status === 'APPROVED' ? '已通过' : a.status === 'REJECTED' ? '已驳回' : '待审核' }}
                </span>
              </td>
              <td data-label="操作" class="actions">
                <button class="btn btn-ghost btn-sm" type="button" @click="openReview(a)">
                  {{ a.status === 'PENDING' ? '审核' : '查看' }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else class="empty-state"><h3>暂无入驻申请</h3></div>
    </section>

    <AppModal :open="modalOpen" title="审核品牌入驻申请" wide @close="modalOpen = false">
      <div v-if="active" class="stack">
        <div class="detail-grid">
          <div class="detail-cell"><span class="lab">品牌名</span><span class="val">{{ active.brandName }}</span></div>
          <div class="detail-cell"><span class="lab">主页标识</span><span class="val mono">{{ active.desiredSlug }}</span></div>
          <div class="detail-cell"><span class="lab">码前缀</span><span class="val mono">{{ active.desiredPrefix }}</span></div>
          <div class="detail-cell"><span class="lab">联系方式</span><span class="val">{{ active.contactName }} {{ active.contactPhone }}</span></div>
        </div>
        <div v-if="active.intro" class="care"><strong>品牌简介：</strong>{{ active.intro }}</div>
        <div v-if="active.licenseUrl || active.trademarkUrl" style="display:flex;gap:10px">
          <a v-if="active.licenseUrl" :href="active.licenseUrl" target="_blank" class="btn btn-secondary btn-sm">查看营业执照</a>
          <a v-if="active.trademarkUrl" :href="active.trademarkUrl" target="_blank" class="btn btn-secondary btn-sm">查看商标证</a>
        </div>

        <template v-if="active.status === 'PENDING' && !resultCreds">
          <div class="form-grid cols-2">
            <div class="field"><label>自动开通的管理员账号</label><input v-model="adminUsername" type="text" /></div>
            <div class="field"><label>初始密码</label><input v-model="adminPassword" type="password" autocomplete="new-password" placeholder="至少 8 位" /></div>
          </div>
          <div class="field"><label>审核备注</label><input v-model="reviewNote" type="text" placeholder="选填" /></div>
        </template>

        <div v-if="resultCreds" class="care">
          <strong>品牌空间已自动开通！请将以下登录信息发给品牌方：</strong>
          <div class="mono" style="margin-top:6px">账号：{{ resultCreds.username }}</div>
        </div>
      </div>

      <template v-if="active?.status === 'PENDING' && !resultCreds" #footer>
        <button class="btn btn-danger" type="button" @click="submitReview(false)">驳回</button>
        <button class="btn btn-primary" type="button" @click="submitReview(true)">通过并开通品牌空间</button>
      </template>
    </AppModal>
  </div>
</template>
