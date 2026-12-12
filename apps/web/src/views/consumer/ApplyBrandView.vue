<script setup lang="ts">
import { ref } from 'vue';
import { apiFetch, uploadFile } from '@/api/client';
import { useUiStore } from '@/stores/ui';
import AppIcon from '@/components/AppIcon.vue';

const ui = useUiStore();
const submitting = ref(false);
const submitted = ref(false);

const form = ref({
  brandName: '',
  englishName: '',
  desiredSlug: '',
  desiredPrefix: '',
  contactName: '',
  contactPhone: '',
  contactEmail: '',
  licenseUrl: '',
  trademarkUrl: '',
  intro: '',
});

async function handleUpload(field: 'licenseUrl' | 'trademarkUrl', e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  try {
    const res = await uploadFile(file);
    form.value[field] = res.url;
    ui.toast('文件上传成功');
  } catch (err: any) {
    ui.toast(err.message || '上传失败', 'bad');
  }
}

async function submit() {
  if (!form.value.brandName || !form.value.desiredSlug || !form.value.desiredPrefix || !form.value.contactName || !form.value.contactPhone) {
    ui.toast('请填写所有必填项', 'bad');
    return;
  }
  submitting.value = true;
  try {
    await apiFetch('/public/brand-applications', {
      method: 'POST',
      skipAuth: true,
      body: JSON.stringify(form.value),
    });
    submitted.value = true;
    ui.toast('入驻申请已提交，等待平台审核');
  } catch (err: any) {
    ui.toast(err.message || '提交失败', 'bad');
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <div class="consumer" data-theme="atelier">
    <header class="site-head">
      <div class="wrap site-head-inner">
        <router-link class="brand" to="/">
          <span class="seal">迹</span>
          <span class="brand-text">
            <span class="brand-name">衣迹服装溯源平台</span>
            <span class="brand-sub">Brand Onboarding</span>
          </span>
        </router-link>
        <nav class="site-nav">
          <router-link to="/" class="btn btn-secondary btn-sm">返回首页</router-link>
        </nav>
      </div>
    </header>

    <main class="section">
      <div class="wrap" style="max-width: 720px">
        <div class="section-head">
          <span class="kicker">品牌入驻申请</span>
          <h2>开通品牌专属溯源空间</h2>
          <p>审核通过后，平台将自动为品牌分配独立码前缀、品牌主页与管理员账号。</p>
        </div>

        <div v-if="submitted" class="panel panel-pad">
          <div class="empty-state">
            <div class="ico"><AppIcon name="check" /></div>
            <h3>入驻申请已提交</h3>
            <p>平台运营人员将审核你的资质信息，通过后即可登录品牌管理后台配置风格与产品档案。</p>
            <router-link to="/" class="btn btn-primary" style="margin-top: 16px">返回首页</router-link>
          </div>
        </div>

        <form v-else class="panel panel-pad" @submit.prevent="submit">
          <div class="form-grid">
            <div class="form-grid cols-2">
              <div class="field">
                <label>品牌名称 <span class="req">*</span></label>
                <input v-model="form.brandName" type="text" placeholder="如：青禾服饰" required />
              </div>
              <div class="field">
                <label>英文名称</label>
                <input v-model="form.englishName" type="text" placeholder="如：QINGHE STUDIO" />
              </div>
            </div>
            <div class="form-grid cols-2">
              <div class="field">
                <label>品牌主页标识 (Slug) <span class="req">*</span></label>
                <input v-model="form.desiredSlug" type="text" placeholder="小写字母，如 qinghe" required />
                <p class="help">将用于品牌主页地址 /b/标识</p>
              </div>
              <div class="field">
                <label>溯源码前缀 <span class="req">*</span></label>
                <input v-model="form.desiredPrefix" type="text" placeholder="2~6位大写字母，如 QH" required />
                <p class="help">全平台唯一，保证溯源码不冲突</p>
              </div>
            </div>
            <div class="form-grid cols-2">
              <div class="field">
                <label>联系人姓名 <span class="req">*</span></label>
                <input v-model="form.contactName" type="text" required />
              </div>
              <div class="field">
                <label>联系电话 <span class="req">*</span></label>
                <input v-model="form.contactPhone" type="tel" required />
              </div>
            </div>
            <div class="field">
              <label>联系邮箱</label>
              <input v-model="form.contactEmail" type="email" />
            </div>
            <div class="form-grid cols-2">
              <div class="field">
                <label>营业执照（图片或 PDF）</label>
                <input type="file" accept="image/*,.pdf" @change="(e) => handleUpload('licenseUrl', e)" />
                <p v-if="form.licenseUrl" class="help" style="color:var(--ok)">已上传</p>
              </div>
              <div class="field">
                <label>商标注册证（可选）</label>
                <input type="file" accept="image/*,.pdf" @change="(e) => handleUpload('trademarkUrl', e)" />
                <p v-if="form.trademarkUrl" class="help" style="color:var(--ok)">已上传</p>
              </div>
            </div>
            <div class="field">
              <label>品牌简介与品类说明</label>
              <textarea v-model="form.intro" rows="3" placeholder="介绍主营服装品类（成衣/校服/户外/童装/工装等）" />
            </div>
            <button class="btn btn-primary btn-block" type="submit" :disabled="submitting">
              {{ submitting ? '提交中…' : '提交入驻申请' }}
            </button>
          </div>
        </form>
      </div>
    </main>
  </div>
</template>
