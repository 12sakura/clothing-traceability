<script setup lang="ts">
defineProps<{ products: { id: string; name: string; styleNo: string }[] }>();
const form = defineModel<Record<string, any>>({ required: true });
</script>
<template>
  <div class="form-grid">
    <div class="form-grid cols-2">
      <div class="field"><label>批次号 <span class="req">*</span></label><input required v-model.trim="form.code" type="text" /></div>
      <div class="field">
        <label>关联产品 <span class="req">*</span></label>
        <select required v-model="form.productId">
          <option v-for="p in products" :key="p.id" :value="p.id">{{ p.name }}（{{ p.styleNo }}）</option>
        </select>
      </div>
    </div>
    <div class="form-grid cols-2">
      <div class="field"><label>生产工厂 <span class="req">*</span></label><input required v-model.trim="form.factory" type="text" /></div>
      <div class="field"><label>工厂编号</label><input v-model="form.factoryCode" type="text" /></div>
    </div>
    <div class="form-grid cols-2">
      <div class="field"><label>生产日期</label><input v-model="form.producedAt" type="date" /></div>
      <div class="field"><label>批次数量</label><input v-model.number="form.quantity" type="number" min="1" /></div>
    </div>
    <div class="field">
      <label>授权销售区域</label>
      <input v-model="form.authorizedRegions" type="text" placeholder="如：上海 / 江苏 / 浙江" />
      <p class="help">用于异地扫码与窜货预警判定，多个省份用斜杠或逗号分隔。</p>
    </div>
    <div class="field"><label>备注</label><textarea v-model="form.note" rows="2" /></div>
  </div>
</template>
