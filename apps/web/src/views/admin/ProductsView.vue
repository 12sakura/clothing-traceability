<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { CATEGORIES } from '@trace/shared';
import { apiFetch, uploadFile } from '@/api/client';
import { useUiStore } from '@/stores/ui';
import AppIcon from '@/components/AppIcon.vue';
import AppModal from '@/components/AppModal.vue';

const ui = useUiStore();
const items = ref<any[]>([]);
const modalOpen = ref(false);
const editingId = ref('');
const saving = ref(false);

const emptyForm = () => ({
  name: '',
  styleNo: '',
  category: CATEGORIES[0],
  fabric: '',
  lining: '',
  execStandard: '',
  safety: '',
  colors: '',
  sizes: '',
  care: '',
  image: '',
});
const form = ref(emptyForm());

async function load() {
  items.value = await apiFetch('/admin/products');
}

function openCreate() {
  editingId.value = '';
  form.value = emptyForm();
  modalOpen.value = true;
}

function openEdit(p: any) {
  editingId.value = p.id;
  form.value = {
    name: p.name || '',
    styleNo: p.styleNo || '',
    category: p.category || CATEGORIES[0],
    fabric: p.fabric || '',
    lining: p.lining || '',
    execStandard: p.execStandard || '',
    safety: p.safety || '',
    colors: p.colors || '',
    sizes: p.sizes || '',
    care: p.care || '',
    image: p.image || '',
  };
  modalOpen.value = true;
}

async function onImageUpload(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  try {
    const res = await uploadFile(file);
    form.value.image = res.url;
    ui.toast('图片上传成功');
  } catch (err: any) {
    ui.toast(err.message || '上传失败', 'bad');
  }
}

async function save() {
  if (!form.value.name || !form.value.styleNo || !form.value.fabric) {
    ui.toast('请填写产品名称、款号与面料成分', 'bad');
    return;
  }
  saving.value = true;
  try {
    if (editingId.value) {
      await apiFetch(`/admin/products/${editingId.value}`, { method: 'PATCH', body: JSON.stringify(form.value) });
    } else {
      await apiFetch('/admin/products', { method: 'POST', body: JSON.stringify(form.value) });
    }
    modalOpen.value = false;
    ui.toast('产品档案已保存');
    await load();
  } catch (err: any) {
    ui.toast(err.message || '保存失败', 'bad');
  } finally {
    saving.value = false;
  }
}

onMounted(load);
</script>

<template>
  <div>
    <div class="page-head">
      <div>
        <h1>产品档案</h1>
        <p>维护品牌成衣档案、吊牌信息与商品图片，消费者扫码查验时实时展示。</p>
      </div>
      <div class="head-actions">
        <button class="btn btn-primary" type="button" @click="openCreate"><AppIcon name="plus" />新增产品</button>
      </div>
    </div>

    <section class="panel">
      <div v-if="items.length" class="table-wrap">
        <table class="dtable">
          <thead>
            <tr>
              <th>产品</th>
              <th>款号</th>
              <th>品类</th>
              <th>批次 / 码</th>
              <th class="actions">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="p in items" :key="p.id">
              <td data-label="产品">
                <div class="thumb-cell">
                  <div class="thumb">
                    <img v-if="p.image" class="od-media od-media-cover" :src="p.image" alt="" style="--od-ratio:4/5" />
                    <div v-else class="img-ph" style="aspect-ratio:4/5" />
                  </div>
                  <div>
                    <div class="cell-strong">{{ p.name }}</div>
                    <div class="cell-sub">{{ p.fabric }}</div>
                  </div>
                </div>
              </td>
              <td data-label="款号"><span class="cell-code mono">{{ p.styleNo }}</span></td>
              <td data-label="品类">{{ p.category }}</td>
              <td data-label="批次 / 码"><span class="num">{{ p._count?.batches || 0 }} 批 · {{ p._count?.codes || 0 }} 码</span></td>
              <td data-label="操作" class="actions">
                <button class="btn btn-ghost btn-sm" type="button" @click="openEdit(p)"><AppIcon name="edit" />编辑</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else class="empty-state"><h3>还没有产品档案</h3><p>点击「新增产品」建立第一份成衣档案。</p></div>
    </section>

    <AppModal :open="modalOpen" :title="editingId ? '编辑产品档案' : '新增产品档案'" @close="modalOpen = false">
      <div class="form-grid">
        <div class="field"><label>产品名称 <span class="req">*</span></label><input v-model="form.name" type="text" placeholder="如：双面呢羊毛大衣" /></div>
        <div class="form-grid cols-2">
          <div class="field"><label>款号 <span class="req">*</span></label><input v-model="form.styleNo" type="text" placeholder="如：CZ-WC-2401" /></div>
          <div class="field">
            <label>品类 <span class="req">*</span></label>
            <select v-model="form.category"><option v-for="c in CATEGORIES" :key="c" :value="c">{{ c }}</option></select>
          </div>
        </div>
        <div class="field"><label>面料成分 <span class="req">*</span></label><input v-model="form.fabric" type="text" placeholder="如：90% 羊毛 · 10% 山羊绒" /></div>
        <div class="field"><label>里料成分</label><input v-model="form.lining" type="text" placeholder="无里布可填「无」" /></div>
        <div class="form-grid cols-2">
          <div class="field"><label>执行标准</label><input v-model="form.execStandard" type="text" placeholder="GB/T 2665-2017" /></div>
          <div class="field"><label>安全类别</label><input v-model="form.safety" type="text" placeholder="GB 18401 B 类" /></div>
        </div>
        <div class="form-grid cols-2">
          <div class="field"><label>颜色</label><input v-model="form.colors" type="text" placeholder="雾灰 / 靛蓝" /></div>
          <div class="field"><label>尺码</label><input v-model="form.sizes" type="text" placeholder="S / M / L / XL" /></div>
        </div>
        <div class="field"><label>洗涤与保养</label><textarea v-model="form.care" rows="2" /></div>
        <div class="field">
          <label>商品图片</label>
          <input type="file" accept="image/*" @change="onImageUpload" />
          <input v-model="form.image" type="text" placeholder="或填入图片 URL" style="margin-top:6px" />
        </div>
      </div>
      <template #footer>
        <button class="btn btn-secondary" type="button" @click="modalOpen = false">取消</button>
        <button class="btn btn-primary" type="button" :disabled="saving" @click="save">{{ saving ? '保存中…' : '保存产品' }}</button>
      </template>
    </AppModal>
  </div>
</template>
