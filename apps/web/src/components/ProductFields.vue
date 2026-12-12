<script setup lang="ts">
import { CATEGORIES } from '@trace/shared';
import { uploadFile } from '@/api/client';
import { useUiStore } from '@/stores/ui';
const ui = useUiStore();
const emit = defineEmits<{ uploading: [state: boolean] }>();
const form = defineModel<Record<string, any>>({ required: true });
async function onImageUpload(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  emit('uploading', true);
  try {
    const target = form.value;
    const res = await uploadFile(file);
    if (target !== form.value) return;
    form.value.image = res.url;
    ui.toast('图片上传成功');
  } catch (err: any) {
    ui.toast(err.message || '上传失败', 'bad');
  } finally { emit('uploading', false); }
}

</script>
<template>
  <div class="form-grid">
    <div class="field"><label>产品名称 <span class="req">*</span></label><input required v-model.trim="form.name" type="text" placeholder="如：双面呢羊毛大衣" /></div>
    <div class="form-grid cols-2">
      <div class="field"><label>款号 <span class="req">*</span></label><input required v-model.trim="form.styleNo" type="text" placeholder="如：CZ-WC-2401" /></div>
      <div class="field">
        <label>品类 <span class="req">*</span></label>
        <select v-model="form.category"><option v-for="c in CATEGORIES" :key="c" :value="c">{{ c }}</option></select>
      </div>
    </div>
    <div class="field"><label>面料成分 <span class="req">*</span></label><input required v-model.trim="form.fabric" type="text" placeholder="如：90% 羊毛 · 10% 山羊绒" /></div>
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
</template>
