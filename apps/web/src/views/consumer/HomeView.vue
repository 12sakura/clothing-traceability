<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { normalizeCode, themeByKey } from '@trace/shared';
import { apiFetch } from '@/api/client';
import { useI18n } from '@/i18n';
import AppIcon from '@/components/AppIcon.vue';
import ScannerModal from '@/components/ScannerModal.vue';

const router = useRouter();
const { t, ui } = useI18n();

const traceInput = ref('');
const inputError = ref('');
const scannerOpen = ref(false);
const site = ref<any>({
  platform: { platformName: '衣迹服装溯源平台', englishName: 'YIJITRACE PLATFORM', announcement: '' },
  brands: [],
  demoCodes: [],
  featuredProducts: [],
});

async function loadSite() {
  try {
    site.value = await apiFetch('/public/site', { skipAuth: true });
  } catch {
    // fallback already set
  }
}

function submitQuery(raw?: string) {
  const code = normalizeCode(raw ?? traceInput.value);
  if (!code) {
    inputError.value = '请输入溯源码后再查验。';
    return;
  }
  if (!/^[A-Z0-9-]{6,48}$/.test(code)) {
    inputError.value = '溯源码格式不正确，仅支持字母、数字与连字符。';
    return;
  }
  inputError.value = '';
  router.push(`/t/${encodeURIComponent(code)}`);
}

function focusTrace() {
  const el = document.getElementById('trace-input');
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => el.focus(), 220);
  }
}

onMounted(loadSite);
</script>

<template>
  <div class="consumer" data-theme="atelier">
    <header class="site-head">
      <div class="wrap site-head-inner">
        <router-link class="brand" to="/">
          <span class="seal">迹</span>
          <span class="brand-text">
            <span class="brand-name">{{ site.platform.platformName }}</span>
            <span class="brand-sub">{{ site.platform.englishName || 'Garment Traceability' }}</span>
          </span>
        </router-link>
        <nav class="site-nav" aria-label="主导航">
          <a href="#brands" class="nav-hide" style="color:inherit;text-decoration:none;font-size:13.5px;padding:6px 10px">{{ t('brandsNav') }}</a>
          <router-link to="/apply" class="nav-hide" style="color:inherit;text-decoration:none;font-size:13.5px;padding:6px 10px">{{ t('applyNav') }}</router-link>
          <button type="button" class="lang-toggle" @click="ui.toggleLang">{{ ui.lang === 'zh' ? 'EN' : '中文' }}</button>
          <router-link to="/login" class="btn btn-secondary btn-sm">{{ t('adminEntry') }}</router-link>
        </nav>
      </div>
    </header>

    <main>
      <section class="hero">
        <span class="hero-vertical" aria-hidden="true">Multi-Brand Provenance Platform</span>
        <div class="wrap hero-grid">
          <div>
            <span class="kicker">多品牌 · 一物一码服装溯源平台</span>
            <h1>{{ t('heroTitle1') }}<em>{{ t('heroTitleEm') }}</em><br />{{ t('heroTitle2') }}</h1>
            <span class="hero-en">Scan · Trace · Verify</span>
            <p class="hero-lead">{{ t('heroLead') }}</p>
            <ul class="hero-points">
              <li><AppIcon name="check" /> 一物一码，防伪校验码二次核验</li>
              <li><AppIcon name="check" /> 工序、质检报告与渠道流向全透明</li>
              <li><AppIcon name="check" /> 异地窜货与高频查询自动预警</li>
            </ul>
          </div>

          <div class="verify-card">
            <div class="verify-inner">
              <div class="verify-head">
                <span class="seal">验</span>
                <div class="verify-title">
                  <strong>溯源码查验</strong>
                  <span>Trace Code Verification</span>
                </div>
              </div>
              <form class="verify-form" novalidate @submit.prevent="submitQuery()">
                <div class="field">
                  <label for="trace-input">{{ t('inputLabel') }}</label>
                  <div class="query-row">
                    <input
                      id="trace-input"
                      v-model="traceInput"
                      type="text"
                      autocomplete="off"
                      spellcheck="false"
                      placeholder="例如 CZ-WC-B2401-0007"
                    />
                    <button class="btn btn-primary" type="submit">
                      <AppIcon name="search" />{{ t('verifyBtn') }}
                    </button>
                  </div>
                  <p class="help">{{ t('inputHelp') }}</p>
                  <p v-if="inputError" class="field-error">{{ inputError }}</p>
                </div>
              </form>

              <div class="verify-actions">
                <button type="button" class="btn btn-secondary" @click="scannerOpen = true">
                  <AppIcon name="scan" />{{ t('scanBtn') }}
                </button>
                <router-link to="/apply" class="btn btn-ghost btn-sm">
                  {{ t('applyNav') }} <AppIcon name="chevron" />
                </router-link>
              </div>

              <div v-if="site.demoCodes.length" class="demo-block">
                <p class="eyebrow">{{ t('demoTitle') }}</p>
                <div class="demo-codes">
                  <button
                    v-for="d in site.demoCodes"
                    :key="d.code"
                    type="button"
                    class="demo-code"
                    @click="submitQuery(d.code)"
                  >
                    <span class="dot" :style="{ background: `var(--${d.tone})` }" />
                    <b>{{ d.label }}</b> {{ d.code }}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section class="trust">
        <div class="wrap">
          <div class="trust-grid">
            <div class="trust-item"><span class="ico"><AppIcon name="qr" /></span><strong>一物一码</strong><p>随机不可推测溯源码 + 可选涂层防伪码，件码与箱码自动关联。</p></div>
            <div class="trust-item"><span class="ico"><AppIcon name="factory" /></span><strong>全链路工序</strong><p>原料入库到出库物流，节点时间、操作方与现场照片可查。</p></div>
            <div class="trust-item"><span class="ico"><AppIcon name="truck" /></span><strong>渠道防窜货</strong><p>手机扫码出入库，实时比对扫码地区与经销商授权区域。</p></div>
            <div class="trust-item"><span class="ico"><AppIcon name="shield" /></span><strong>多品牌独立主题</strong><p>支持时装、校服、户外、童装、工装 5 套消费端风格。</p></div>
          </div>
        </div>
      </section>

      <!-- 入驻品牌 -->
      <section v-if="site.brands.length" id="brands" class="section">
        <div class="wrap">
          <div class="section-head">
            <span class="kicker">入驻品牌</span>
            <h2>多品牌独立溯源空间</h2>
            <p>每个入驻品牌拥有独立数据空间、专属码前缀、品牌主页与自定义消费端风格。</p>
          </div>
          <div class="brand-grid">
            <router-link v-for="b in site.brands" :key="b.id" :to="`/b/${b.slug}`" class="brand-card">
              <div class="brand-card-head">
                <div>
                  <strong style="font-size: 17px">{{ b.name }}</strong>
                  <div class="cell-sub mono">{{ b.englishName || b.slug }} · 前缀 {{ b.codePrefix }}</div>
                </div>
                <span class="pill info">{{ themeByKey(b.theme).name }}</span>
              </div>
              <p class="help" style="margin: 0; line-height: 1.6">{{ b.description || '已接入全链路一物一码服装溯源体系。' }}</p>
              <span class="archive-cta" style="margin-top: auto">进入品牌主页 <AppIcon name="chevron" /></span>
            </router-link>
          </div>
        </div>
      </section>

      <!-- 精选产品档案 -->
      <section v-if="site.featuredProducts.length" class="section section-alt">
        <div class="wrap">
          <div class="section-head">
            <span class="kicker">产品档案</span>
            <h2>每一件成衣，都有独立数字护照</h2>
            <p>点击任意示范成衣，直接体验扫码查验结果页与对应品牌的主题视觉。</p>
          </div>
          <div class="archive-grid">
            <a
              v-for="(p, i) in site.featuredProducts"
              :key="p.id"
              href="javascript:void(0)"
              class="archive-card"
              @click.prevent="p.sampleCode ? submitQuery(p.sampleCode) : router.push(`/b/${p.brand.slug}`)"
            >
              <div class="archive-media">
                <span class="archive-tag">{{ p.brand?.name }} · {{ p.category }}</span>
                <span class="archive-index">{{ String(i + 1).padStart(2, '0') }}</span>
                <img v-if="p.image" class="od-media od-media-cover" :src="p.image" :alt="p.name" loading="lazy" />
                <div v-else class="img-ph" style="aspect-ratio: 2/3">图片待补充</div>
              </div>
              <div class="archive-body">
                <span class="style">{{ p.styleNo }}</span>
                <h3>{{ p.name }}</h3>
                <div class="archive-meta"><span>{{ p.batchCount }} 个批次</span><span>{{ p.fabric }}</span></div>
                <span class="archive-cta">查看溯源档案 <AppIcon name="chevron" /></span>
              </div>
            </a>
          </div>
        </div>
      </section>

      <section id="how" class="section">
        <div class="wrap">
          <div class="section-head">
            <span class="kicker">溯源链路</span>
            <h2>一件衣服，四个可核对的阶段</h2>
            <p>溯源码把分散在面料、工厂、质检与流通环节的记录串成一条可核对的链路。</p>
          </div>
          <div class="flow-grid">
            <div class="flow-step"><div class="flow-num">01</div><h3>原料与纺造</h3><p>记录面料成分、原料来源与织造日期，形成批次起点。</p></div>
            <div class="flow-step"><div class="flow-num">02</div><h3>裁剪与缝制</h3><p>逐批登记工厂、产线与关键工序，责任到环节。</p></div>
            <div class="flow-step"><div class="flow-num">03</div><h3>质检与赋码</h3><p>检测报告原件挂接批次，批量生成随机溯源码与防伪码。</p></div>
            <div class="flow-step"><div class="flow-num">04</div><h3>流通与查验</h3><p>仓储手机扫码出入库，消费者扫码核对真伪与流向。</p></div>
          </div>
        </div>
      </section>
    </main>

    <div class="mobile-cta" role="group" aria-label="快速查验">
      <button class="btn btn-secondary" type="button" @click="focusTrace">
        <AppIcon name="search" />{{ t('inputCodeBtn') }}
      </button>
      <button class="btn btn-primary" type="button" @click="scannerOpen = true">
        <AppIcon name="scan" />{{ t('scanBtn') }}
      </button>
    </div>

    <footer class="site-foot">
      <div class="wrap">
        <div class="foot-grid">
          <div class="brand">
            <span class="seal">迹</span>
            <span class="brand-text">
              <span class="brand-name">{{ site.platform.platformName }}</span>
              <span class="brand-sub">Multi-Brand Garment Traceability</span>
            </span>
          </div>
          <p class="foot-note">多品牌服装一物一码防伪溯源平台。支持品牌自主入驻、独立主题风格、仓储手机扫码作业与防窜货预警。</p>
        </div>
        <p class="foot-meta">
          <router-link to="/apply" style="color:inherit;margin-right:16px">申请品牌入驻</router-link>
          <router-link to="/login" style="color:inherit">品牌 / 平台管理后台</router-link>
        </p>
      </div>
    </footer>

    <ScannerModal
      :open="scannerOpen"
      theme="atelier"
      :demo-codes="site.demoCodes"
      @close="scannerOpen = false"
      @detected="(c) => submitQuery(c)"
    />
  </div>
</template>
