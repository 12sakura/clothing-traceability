<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { APPEAL_STATUS_META, AppealStatus } from '@trace/shared';
import { apiFetch } from '@/api/client';
import { useUiStore } from '@/stores/ui';
import { fmtDateTime } from '@/utils/format';
import AppIcon from '@/components/AppIcon.vue';
import AppModal from '@/components/AppModal.vue';

const ui = useUiStore();
const appeals = ref<any[]>([]);
const modalOpen = ref(false);
const active = ref<any>(null);
const form = ref({ status: AppealStatus.PROCESSING, reply: '' });

async function load() {
  appeals.value = await apiFetch('/admin/appeals');
}

function openResolve(a: any) {
  active.value = a;
  form.value = { status: a.status, reply: a.reply || '' };
  modalOpen.value = true;
}

async function save() {
  if (!active.value) return;
  try {
    await apiFetch(`/admin/appeals/${active.value.id}`, {
      method: 'PATCH',
      body: JSON.stringify(form.value),
    });
    modalOpen.value = false;
    ui.toast('申诉处理已保存');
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
        <h1>申诉处理</h1>
        <p>处理消费者提交的真伪疑问，回复结果会实时回显在消费者端。</p>
      </div>
    </div>

    <section class="panel">
      <div v-if="appeals.length" class="table-wrap">
        <table class="dtable">
          <thead>
            <tr>
              <th>提交时间</th>
              <th>溯源码</th>
              <th>类型</th>
              <th>联系方式</th>
              <th>状态</th>
              <th class="actions">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="a in appeals" :key="a.id">
              <td data-label="提交时间"><span class="mono small">{{ fmtDateTime(a.createdAt) }}</span></td>
              <td data-label="溯源码"><span class="mono cell-code">{{ a.code }}</span></td>
              <td data-label="类型">{{ a.type }}</td>
              <td data-label="联系方式">{{ a.contact }}</td>
              <td data-label="状态">
                <span class="pill" :class="APPEAL_STATUS_META[a.status as AppealStatus]?.tone">
                  <span class="dot" />{{ APPEAL_STATUS_META[a.status as AppealStatus]?.label }}
                </span>
              </td>
              <td data-label="操作" class="actions">
                <button class="btn btn-ghost btn-sm" type="button" @click="openResolve(a)">
                  <AppIcon :name="a.status === 'RESOLVED' ? 'eye' : 'message'" />{{ a.status === 'RESOLVED' ? '查看' : '处理' }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else class="empty-state"><h3>暂无申诉记录</h3></div>
    </section>

    <AppModal :open="modalOpen" title="处理申诉" :sub="active ? `提交于 ${fmtDateTime(active.createdAt)}` : ''" wide @close="modalOpen = false">
      <div v-if="active" class="stack">
        <div class="detail-grid">
          <div class="detail-cell"><span class="lab">溯源码</span><span class="val mono">{{ active.code }}</span></div>
          <div class="detail-cell"><span class="lab">类型</span><span class="val">{{ active.type }}</span></div>
          <div class="detail-cell"><span class="lab">联系方式</span><span class="val">{{ active.contact }}</span></div>
        </div>
        <div class="care"><strong>消费者描述：</strong>{{ active.message }}</div>
        <div v-if="active.images?.length" style="display:flex;gap:8px;flex-wrap:wrap">
          <a v-for="(img, i) in active.images" :key="i" :href="img" target="_blank" rel="noopener">
            <img :src="img" style="width:72px;height:72px;object-fit:cover;border-radius:6px;border:1px solid var(--line)" />
          </a>
        </div>
        <div class="form-grid">
          <div class="field">
            <label>处理状态</label>
            <select v-model="form.status">
              <option :value="AppealStatus.PENDING">待处理</option>
              <option :value="AppealStatus.PROCESSING">处理中</option>
              <option :value="AppealStatus.RESOLVED">已处理</option>
            </select>
          </div>
          <div class="field">
            <label>回复内容（消费者端可见）</label>
            <textarea v-model="form.reply" rows="3" placeholder="填写核实结果与处理建议" />
          </div>
        </div>
      </div>
      <template #footer>
        <button class="btn btn-secondary" type="button" @click="modalOpen = false">关闭</button>
        <button class="btn btn-primary" type="button" @click="save">保存处理</button>
      </template>
    </AppModal>
  </div>
</template>
