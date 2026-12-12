<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { normalizeCode, themeByKey } from '@trace/shared';
import { apiFetch } from '@/api/client';
import AppIcon from '@/components/AppIcon.vue';
import ScannerModal from '@/components/ScannerModal.vue';

const route = useRoute();
const router = useRouter();

const loading = ref(true);
const error = ref('');
const data = ref<any>(null);
const traceInput = ref('');
const scannerOpen = ref(false);

const theme = computed(() => themeByKey(data.value?.brand?.theme));

async function load() {
  loading.value = true;
  error.value = '';
  try {
    data.value = await apiFetch(`/public/brands/${encodeURIComponent(String(route.params.slug))}`, { skipAuth: true });
    document.title = `${data.value.brand.name} · ${theme.value.word}溯源`;
  } catch (e: any) {
    error.value = e.message || '品牌主页不存在';
  } finally {
    loading.value = false;
  }
}

function goVerify(raw?: string) {
  const code = normalizeCode(raw ?? traceInput.value);
  if (!code) return;
  router.push(`/t/${encodeURIComponent(code)}`);
}

watch(() => route.params.slug, load);
onMounted(load);
</script>

<template>
  <div class="consumer" :data-theme="theme.key">
    <header class="site-head">
      <div class="wrap site-head-inner">
        <router-link class="brand" :to="`/b/${route.params.slug}`">
          <span class="seal">{{ (data?.brand?.name || '牌').slice(0, 1) }}</span>
          <span class="brand-text">
            <span class="brand-name">{{ data?.brand?.name || '品牌主页' }}</span>
            <span class="brand-sub">{{ data?.brand?.englishName || 'Brand Provenance' }}</span>
          </span>
        </router-link>
        <nav class="site-nav">
          <router-link to="/" class="btn btn-ghost btn-sm" style="color:var(--chrome-ink)">平台首页</router-link>
          <router-link to="/login" class="btn btn-secondary btn-sm">品牌后台</router-link>
        </nav>
      </div>
    </header>

    <main v-if="loading" class="section">
      <div class="wrap"><div class="empty-state"><h3>加载品牌档案中…</h3></div></div>
    </main>

    <main v-else-if="error" class="section">
      <div class="wrap">
        <div class="empty-state">
          <h3>{{ error }}</h3>
          <router-link to="/" class="btn btn-primary" style="margin-top:14px">返回平台首页</router-link>
        </div>
      </div>
    </main>

    <main v-else-if="data">
      <section class="hero">
        <div class="wrap hero-grid">
          <div>
            <span class="kicker">官方授权 · {{ theme.word }}溯源主页</span>
            <h1>{{ data.brand.name }}</h1>
            <span class="hero-en">{{ data.brand.englishName || data.brand.slug.toUpperCase() }}</span>
            <p class="hero-lead">{{ data.brand.description || '每一件产品均拥有独立溯源码，扫码核对真伪、批次、质检与流向。' }}</p>
            <p v-if="data.brand.servicePhone" class="help" style="color:var(--hero-muted)">官方客服：{{ data.brand.servicePhone }}</p>
          </div>

          <div class="verify-card">
            <div class="verify-inner">
              <div class="verify-head">
                <span class="seal">验</span>
                <div class="verify-title">
                  <strong>{{ data.brand.name }} · 验真</strong>
                  <span>码前缀 {{ data.brand.codePrefix }}</span>
                </div>
              </div>
              <form class="verify-form" @submit.prevent="goVerify()">
                <div class="field">
                  <label for="brand-trace-input">输入本品牌吊牌溯源码</label>
                  <div class="query-row">
                    <input id="brand-trace-input" v-model="traceInput" type="text" :placeholder="`例如 ${data.brand.codePrefix}-...`" />
                    <button class="btn btn-primary" type="submit"><AppIcon name="search" />查验</button>
                  </div>
                </div>
              </form>
              <div class="verify-actions">
                <button type="button" class="btn btn-secondary" @click="scannerOpen = true">
                  <AppIcon name="scan" />扫码查验
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section class="section">
        <div class="wrap">
          <div class="section-head">
            <span class="kicker">产品档案</span>
            <h2>本品牌已登记的{{ theme.word }}档案</h2>
          </div>
          <div v-if="data.products.length" class="archive-grid">
            <a
              v-for="(p, i) in data.products"
              :key="p.id"
              href="javascript:void(0)"
              class="archive-card"
              @click.prevent="p.sampleCode && goVerify(p.sampleCode)"
            >
              <div class="archive-media">
                <span class="archive-tag">{{ p.category }}</span>
                <span class="archive-index">{{ String(i + 1).padStart(2, '0') }}</span>
                <img v-if="p.image" class="od-media od-media-cover" :src="p.image" :alt="p.name" loading="lazy" />
                <div v-else class="img-ph" style="aspect-ratio:2/3">图片待补充</div>
              </div>
              <div class="archive-body">
                <span class="style">{{ p.styleNo }}</span>
                <h3>{{ p.name }}</h3>
                <div class="archive-meta"><span>{{ p.batchCount }} 个批次</span><span>{{ p.fabric }}</span></div>
                <span v-if="p.sampleCode" class="archive-cta">查看溯源示例 <AppIcon name="chevron" /></span>
              </div>
            </a>
          </div>
          <div v-else class="empty-state"><h3>暂无公开产品档案</h3></div>
        </div>
      </section>
    </main>

    <div class="mobile-cta">
      <button class="btn btn-primary" style="grid-column:1 / -1" type="button" @click="scannerOpen = true">
        <AppIcon name="scan" />扫码验真
      </button>
    </div>

    <ScannerModal :open="scannerOpen" :theme="theme.key" @close="scannerOpen = false" @detected="goVerify" />
  </div>
</template>
