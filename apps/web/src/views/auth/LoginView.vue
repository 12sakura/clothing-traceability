<script setup lang="ts">
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { UserRole } from '@trace/shared';
import { useAuthStore } from '@/stores/auth';
import { useUiStore } from '@/stores/ui';
import AppIcon from '@/components/AppIcon.vue';

const router = useRouter();
const auth = useAuthStore();
const ui = useUiStore();

const username = ref('admin');
const password = ref('cz-2024');
const loading = ref(false);
const error = ref('');

function quickFill(u: string, p: string) {
  username.value = u;
  password.value = p;
}

async function submit() {
  if (!username.value.trim() || !password.value) {
    error.value = '请输入账号和密码';
    return;
  }
  loading.value = true;
  error.value = '';
  try {
    const user = await auth.login(username.value.trim(), password.value);
    ui.toast(`欢迎回来，${user.displayName}`);
    if (user.role === UserRole.PLATFORM_ADMIN || user.role === UserRole.PLATFORM_OPS) {
      router.replace('/platform');
    } else if (user.role === UserRole.BRAND_WAREHOUSE) {
      router.replace('/ops');
    } else {
      router.replace('/admin');
    }
  } catch (e: any) {
    error.value = e.message || '登录失败';
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <div class="auth">
    <div class="auth-brand">
      <div class="brand">
        <span class="seal">迹</span>
        <span class="brand-text">
          <span class="brand-name">衣迹溯源平台</span>
          <span class="brand-sub">Multi-Brand Provenance</span>
        </span>
      </div>
      <div>
        <h1>让每一件成衣<br />都有据可查</h1>
        <p>支持多品牌独立管理产品档案、生产批次、一物一码赋码、仓储扫码出入库与全渠道防窜货。</p>
      </div>
      <p class="auth-foot">YIJITRACE · 平台运营与品牌管理统一登录</p>
    </div>

    <div class="auth-form-wrap">
      <div class="auth-card">
        <h2>管理后台登录</h2>
        <p class="sub">平台管理员、品牌管理员、仓储作业员与经销商均可在此登录。</p>

        <form class="auth-form" @submit.prevent="submit">
          <div class="field">
            <label for="login-user">账号 <span class="req">*</span></label>
            <input id="login-user" v-model="username" type="text" autocomplete="username" />
          </div>
          <div class="field">
            <label for="login-pass">密码 <span class="req">*</span></label>
            <input id="login-pass" v-model="password" type="password" autocomplete="current-password" />
          </div>
          <p v-if="error" class="field-error">{{ error }}</p>
          <button class="btn btn-primary btn-block" type="submit" :disabled="loading">
            <AppIcon name="lock" />{{ loading ? '登录中…' : '登录管理后台' }}
          </button>
        </form>

        <div class="auth-hint">
          <div style="margin-bottom: 6px"><strong>示范账号（点击快速填充）：</strong></div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="demo-code" @click="quickFill('platform', 'Platform@2024')">平台超管</button>
            <button type="button" class="demo-code" @click="quickFill('admin', 'cz-2024')">澄织品牌管理员</button>
            <button type="button" class="demo-code" @click="quickFill('cz_ops', 'cz-2024')">仓储扫码员</button>
            <button type="button" class="demo-code" @click="quickFill('qingsong_admin', 'qs-2024')">青松校园品牌</button>
          </div>
        </div>

        <router-link to="/" class="btn btn-ghost btn-sm auth-back">
          <AppIcon name="arrowleft" />返回消费者查验
        </router-link>
      </div>
    </div>
  </div>
</template>
