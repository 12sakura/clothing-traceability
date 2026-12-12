<script setup lang="ts">
import { useAuthStore } from '@/stores/auth';
const access = useAuthStore();
import { ref, onMounted } from 'vue';
import { DEALER_LEVELS } from '@trace/shared';
import { apiFetch } from '@/api/client';
import { useUiStore } from '@/stores/ui';
import { fmtDate } from '@/utils/format';
import AppIcon from '@/components/AppIcon.vue';
import AppModal from '@/components/AppModal.vue';

const ui = useUiStore();
const dealers = ref<any[]>([]);
const modalOpen = ref(false);
const editingId = ref('');
const form = ref({ name: '', level: DEALER_LEVELS[1], regions: '', address: '', since: '', contact: '', parentId: '' });

async function load() {
  dealers.value = await apiFetch('/admin/dealers');
}

function openCreate() {
  editingId.value = '';
  form.value = { name: '', level: DEALER_LEVELS[1], regions: '', address: '', since: new Date().toISOString().slice(0, 10), contact: '', parentId: '' };
  modalOpen.value = true;
}

function openEdit(d: any) {
  editingId.value = d.id;
  form.value = {
    name: d.name,
    level: d.level,
    regions: (d.regions || []).join(' / '),
    address: d.address || '',
    since: d.since ? fmtDate(d.since) : '',
    contact: d.contact || '',
    parentId: d.parentId || '',
  };
  modalOpen.value = true;
}

async function save() {
  if (!form.value.name) return ui.toast('请填写经销商名称', 'bad');
  try {
    if (editingId.value) {
      await apiFetch(`/admin/dealers/${editingId.value}`, { method: 'PATCH', body: JSON.stringify(form.value) });
    } else {
      await apiFetch('/admin/dealers', { method: 'POST', body: JSON.stringify(form.value) });
    }
    modalOpen.value = false;
    ui.toast('经销商已保存');
    await load();
  } catch (err: any) {
    ui.toast(err.message || '保存失败', 'bad');
  }
}

onMounted(load);
</script>

<template>
  <div>
    <div class="page-head">
      <div>
        <h1>经销商与授权区域</h1>
        <p>维护直营店、授权经销与上下级渠道，用于出库绑定与防窜货区域比对。</p>
      </div>
      <div class="head-actions">
        <button v-if="access.user?.role === 'BRAND_ADMIN'" class="btn btn-primary" type="button" @click="openCreate"><AppIcon name="plus" />新增经销商</button>
      </div>
    </div>

    <section class="panel">
      <div v-if="dealers.length" class="table-wrap">
        <table class="dtable">
          <thead>
            <tr>
              <th>经销商</th>
              <th>类型</th>
              <th>授权区域</th>
              <th>联系方式</th>
              <th>区域扫码</th>
              <th v-if="access.user?.role === 'BRAND_ADMIN'" class="actions">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="d in dealers" :key="d.id">
              <td data-label="经销商">
                <div class="cell-strong">{{ d.name }}</div>
                <div v-if="d.address" class="cell-sub">{{ d.address }}</div>
              </td>
              <td data-label="类型"><span class="pill neutral">{{ d.level }}</span></td>
              <td data-label="授权区域"><span class="small">{{ d.regions?.join('、') || '未设置' }}</span></td>
              <td data-label="联系方式"><span class="mono small">{{ d.contact || '—' }}</span></td>
              <td data-label="区域扫码"><span class="num">{{ d.regionScanCount || 0 }}</span></td>
              <td v-if="access.user?.role === 'BRAND_ADMIN'" data-label="操作" class="actions">
                <button v-if="access.user?.role === 'BRAND_ADMIN'" class="btn btn-ghost btn-sm" type="button" @click="openEdit(d)"><AppIcon name="edit" />编辑</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else class="empty-state"><h3>还没有经销商</h3></div>
    </section>

    <AppModal v-if="access.user?.role === 'BRAND_ADMIN'" :open="modalOpen" :title="editingId ? '编辑经销商' : '新增经销商'" @close="modalOpen = false">
      <div class="form-grid">
        <div class="field"><label>经销商名称 <span class="req">*</span></label><input v-model="form.name" type="text" /></div>
        <div class="form-grid cols-2">
          <div class="field">
            <label>合作类型</label>
            <select v-model="form.level"><option v-for="l in DEALER_LEVELS" :key="l" :value="l">{{ l }}</option></select>
          </div>
          <div class="field">
            <label>上级经销商（可选）</label>
            <select v-model="form.parentId">
              <option value="">无（一级渠道）</option>
              <option v-for="d in dealers.filter((x) => x.id !== editingId)" :key="d.id" :value="d.id">{{ d.name }}</option>
            </select>
          </div>
        </div>
        <div class="field"><label>授权区域（省份）</label><input v-model="form.regions" type="text" placeholder="如：上海 / 江苏 / 浙江" /></div>
        <div class="field"><label>门店地址</label><input v-model="form.address" type="text" /></div>
        <div class="form-grid cols-2">
          <div class="field"><label>合作起始</label><input v-model="form.since" type="date" /></div>
          <div class="field"><label>联系方式</label><input v-model="form.contact" type="text" /></div>
        </div>
      </div>
      <template #footer>
        <button class="btn btn-secondary" type="button" @click="modalOpen = false">取消</button>
        <button class="btn btn-primary" type="button" @click="save">保存经销商</button>
      </template>
    </AppModal>
  </div>
</template>
