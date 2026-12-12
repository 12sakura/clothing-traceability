<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { APPEAL_TYPES, CODE_STATUS_META, LOGISTICS_LABELS, themeByKey, CodeStatus, LogisticsType } from '@trace/shared';
import { apiFetch, uploadFile } from '@/api/client';
import { useUiStore } from '@/stores/ui';
import { fmtDate, fmtDateTime, fmtShort } from '@/utils/format';
import AppIcon from '@/components/AppIcon.vue';
import AppModal from '@/components/AppModal.vue';

const route = useRoute();
const router = useRouter();
const ui = useUiStore();

const loading = ref(true);
const error = ref('');
const res = ref<any>(null);
const pinInput = ref('');
const pinLoading = ref(false);

const appealOpen = ref(false);
const appealForm = ref({ type: APPEAL_TYPES[0], contact: '', message: '', images: [] as string[] });
const appealSubmitting = ref(false);

const theme = computed(() => themeByKey(res.value?.brand?.theme));

const verdict = computed(() => {
  const r = res.value;
  if (!r || r.status === 'NOTFOUND') {
    return { tone: 'bad', seal: '止', statusLabel: '查无此码', title: '查无此码', desc: '该溯源码不在平台赋码记录中。请核对吊牌字符是否完整，或发起申诉由官方核实。' };
  }
  if (r.status === 'UNACTIVATED') {
    return { tone: 'warn', seal: '待', statusLabel: '未激活', title: '该码尚未激活', desc: '该码已生成但尚未激活，通常表示批次仍在生产或尚未出厂，暂不能作为购买凭证。' };
  }
  if (r.status === 'FROZEN') {
    return { tone: 'bad', seal: '止', statusLabel: '已冻结', title: '该码已被冻结', desc: '品牌已暂停该码使用（可能涉及异常流出或防伪码多次错误），请勿据此购买并联系客服核实。' };
  }
  if (r.status === 'VOID') {
    return { tone: 'bad', seal: '止', statusLabel: '已作废', title: '该码已作废', desc: '该码已注销，不再代表有效商品。若在正常渠道购买，请保留凭证并发起申诉。' };
  }
  if (r.anomalies) {
    return { tone: 'warn', seal: '慎', statusLabel: '正常 · 有提示', title: '正品 · 存在风险提示', desc: '该码与批次记录一致，但查询记录出现异常（异地、高频或防伪码异常），请谨慎判断。' };
  }
  return {
    tone: 'ok',
    seal: '真',
    statusLabel: '正品',
    title: '正品验证通过',
    desc: `该码与「${r.product?.name || '该商品'}」的批次记录一致，状态正常，可放心核对下方溯源档案。`,
  };
});

const warnings = computed(() => {
  const r = res.value;
  if (!r || r.status === 'NOTFOUND') return [];
  const list: Array<{ tone: string; title: string; text: string }> = [];
  if (r.pinVerified === true) {
    list.push({ tone: 'info', title: '防伪校验码核验通过', text: '吊牌隐藏防伪校验码与服务器记录完全一致。' });
  } else if (r.pinVerified === false) {
    list.push({ tone: 'bad', title: '防伪校验码不匹配', text: '输入的涂层防伪码与系统记录不符，请核对是否输错；多次失败将自动冻结该码。' });
  }
  if (r.status === 'ACTIVE' && r.scanStats) {
    if (r.scanStats.recentCount >= r.scanStats.recentThreshold) {
      list.push({
        tone: 'warn',
        title: '近期查询频繁',
        text: `过去 ${r.scanStats.recentHours} 小时内该码被查询 ${r.scanStats.recentCount} 次，可能存在吊牌翻用风险。`,
      });
    }
    if (r.scanStats.crossRegionCount > 0) {
      list.push({
        tone: 'warn',
        title: '异地扫码记录',
        text: `有 ${r.scanStats.crossRegionCount} 次扫码地点（${r.scanStats.crossRegionCities.join('、') || '非授权区'}）不在授权销售区域内。`,
      });
    }
    if (r.scanStats.total === 1) {
      list.push({ tone: 'info', title: '首次查验', text: '这是该码的第一次查询，符合正品首次验证预期。' });
    } else {
      list.push({ tone: 'info', title: '非首次查询', text: `该码此前已被查询 ${r.scanStats.total - 1} 次，本次为第 ${r.scanStats.total} 次。` });
    }
  }
  return list;
});

async function runVerify(pin?: string) {
  const code = String(route.params.code || '');
  if (!code) return;
  if (pin) pinLoading.value = true;
  else loading.value = true;
  error.value = '';
  try {
    const qs = pin ? `?pin=${encodeURIComponent(pin)}` : '';
    res.value = await apiFetch(`/public/verify/${encodeURIComponent(code)}${qs}`, { skipAuth: true });
    document.title = `查验结果 · ${res.value?.brand?.name || '衣迹溯源'}`;
    if (res.value?.scanId && !pin) {
      trySilentGeo(res.value.scanId);
    }
  } catch (e: any) {
    error.value = e.message || '查验失败';
  } finally {
    loading.value = false;
    pinLoading.value = false;
  }
}

function trySilentGeo(scanId: string) {
  if (!navigator.geolocation || !navigator.permissions?.query) return;
  navigator.permissions
    .query({ name: 'geolocation' as PermissionName })
    .then((perm) => {
      if (perm.state !== 'granted') return;
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          apiFetch(`/public/scans/${scanId}/geo`, {
            method: 'PATCH',
            body: JSON.stringify({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
            skipAuth: true,
          }).catch(() => {});
        },
        () => {},
        { timeout: 4000, maximumAge: 300000 },
      );
    })
    .catch(() => {});
}

async function onUploadAppealImg(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  try {
    const up = await uploadFile(file);
    appealForm.value.images.push(up.url);
    ui.toast('凭证图片已上传');
  } catch (err: any) {
    ui.toast(err.message || '上传失败', 'bad');
  } finally {
    input.value = '';
  }
}

async function submitAppeal() {
  if (!appealForm.value.contact.trim() || !appealForm.value.message.trim()) {
    ui.toast('请填写联系方式与问题描述', 'bad');
    return;
  }
  appealSubmitting.value = true;
  try {
    await apiFetch('/public/appeals', {
      method: 'POST',
      skipAuth: true,
      body: JSON.stringify({
        code: res.value.code,
        ...appealForm.value,
      }),
    });
    appealOpen.value = false;
    appealForm.value = { type: APPEAL_TYPES[0], contact: '', message: '', images: [] };
    ui.toast('申诉已提交，品牌客服将尽快核实');
    await runVerify();
  } catch (err: any) {
    ui.toast(err.message || '提交失败', 'bad');
  } finally {
    appealSubmitting.value = false;
  }
}

watch(() => route.params.code, () => runVerify());
onMounted(() => runVerify());
</script>

<template>
  <div class="consumer" :data-theme="theme.key">
    <header class="site-head">
      <div class="wrap site-head-inner">
        <router-link class="brand" :to="res?.brand ? `/b/${res.brand.slug}` : '/'">
          <span class="seal">{{ (res?.brand?.name || '迹').slice(0, 1) }}</span>
          <span class="brand-text">
            <span class="brand-name">{{ res?.brand?.name || '衣迹溯源' }}</span>
            <span class="brand-sub">{{ res?.brand?.englishName || 'Garment Traceability' }}</span>
          </span>
        </router-link>
        <nav class="site-nav">
          <router-link to="/" class="btn btn-secondary btn-sm">返回首页</router-link>
        </nav>
      </div>
    </header>

    <main class="result-shell">
      <div class="wrap">
        <button class="back-link" type="button" @click="router.push('/')">
          <AppIcon name="arrowleft" />重新查询
        </button>

        <div v-if="loading" class="panel panel-pad">
          <div class="empty-state"><h3>正在核验溯源码…</h3></div>
        </div>

        <div v-else-if="error" class="panel panel-pad">
          <div class="empty-state"><h3>{{ error }}</h3></div>
        </div>

        <template v-else-if="res">
          <section class="verdict" :class="`tone-${verdict.tone}`">
            <div class="verdict-seal">{{ verdict.seal }}</div>
            <div>
              <span class="verdict-en">Verification Record</span>
              <h1>{{ verdict.title }}</h1>
              <p>{{ verdict.desc }}</p>
            </div>
            <div class="verdict-side">
              <span class="code">{{ res.code }}</span>
              <span class="pill" :class="verdict.tone">
                <span class="dot" />{{ verdict.statusLabel }}
              </span>
            </div>
          </section>

          <!-- Anti-counterfeit PIN Secondary Verification -->
          <div v-if="res.requiresPin && res.status === 'ACTIVE'" class="pin-box">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
              <strong>刮开涂层 · 防伪校验码二次核验</strong>
              <span v-if="res.pinHint" class="help" style="margin:0">{{ res.pinHint }}</span>
            </div>
            <form class="pin-row" @submit.prevent="runVerify(pinInput)">
              <input v-model="pinInput" type="text" placeholder="输入吊牌涂层下的 4~6 位防伪码" autocomplete="off" />
              <button class="btn btn-primary" type="submit" :disabled="pinLoading">
                {{ pinLoading ? '核验中…' : '核验防伪码' }}
              </button>
            </form>
          </div>

          <!-- Meta strip -->
          <div v-if="res.status !== 'NOTFOUND' && res.scanStats" class="meta-strip">
            <div class="meta-cell">
              <span class="lab">首次查询</span>
              <span class="val">{{ fmtDateTime(res.scanStats.firstScanAt) }}</span>
            </div>
            <div class="meta-cell">
              <span class="lab">累计查询</span>
              <span class="val">{{ res.scanStats.total }} 次</span>
            </div>
            <div class="meta-cell">
              <span class="lab">最近定位</span>
              <span class="val">
                {{
                  res.scanStats.latestLocated?.city
                    ? `${res.scanStats.latestLocated.city} · ${fmtShort(res.scanStats.latestLocated.at)}`
                    : '本机查询'
                }}
              </span>
            </div>
            <div class="meta-cell">
              <span class="lab">赋码批次</span>
              <span class="val mono">{{ res.batch?.code || '—' }}</span>
            </div>
          </div>

          <!-- Warnings -->
          <div v-if="warnings.length" class="notice-list">
            <div v-for="(w, i) in warnings" :key="i" class="notice" :class="`tone-${w.tone}`">
              <AppIcon :name="w.tone === 'info' ? 'check' : 'alert'" />
              <div><strong>{{ w.title }}</strong>。{{ w.text }}</div>
            </div>
          </div>

          <!-- Not Found Body -->
          <div v-if="res.status === 'NOTFOUND'" class="panel panel-pad">
            <div class="empty-state">
              <div class="ico"><AppIcon name="box" /></div>
              <h3>没有找到这个溯源码</h3>
              <p>请确认吊牌字符是否完整。若确认在正规渠道购买，可发起申诉由平台/品牌核实。</p>
              <button class="btn btn-secondary" type="button" style="margin-top:16px" @click="appealOpen = true">
                <AppIcon name="message" />发起真伪申诉
              </button>
            </div>
          </div>

          <!-- Found Grid -->
          <div v-else class="result-grid">
            <div class="result-col">
              <!-- Product Identity -->
              <section v-if="res.product" class="panel">
                <div class="panel-head">
                  <h2>产品身份</h2>
                  <span class="sub">款号 {{ res.product.styleNo }}</span>
                </div>
                <div class="product-card">
                  <figure class="product-figure">
                    <div class="frame">
                      <img v-if="res.product.image" class="od-media" :src="res.product.image" :alt="res.product.name" />
                      <div v-else class="img-ph" style="aspect-ratio:3/4">图片待补充</div>
                    </div>
                  </figure>
                  <div>
                    <h3 class="product-name">{{ res.product.name }}</h3>
                    <p class="product-style">{{ res.product.category }} · {{ res.product.styleNo }}</p>
                    <dl class="spec-grid">
                      <div class="spec-cell"><dt>面料成分</dt><dd>{{ res.product.fabric }}</dd></div>
                      <div class="spec-cell"><dt>里料成分</dt><dd>{{ res.product.lining || '无' }}</dd></div>
                      <div class="spec-cell"><dt>颜色</dt><dd>{{ res.product.colors || '—' }}</dd></div>
                      <div class="spec-cell"><dt>尺码</dt><dd>{{ res.product.sizes || '—' }}</dd></div>
                      <div class="spec-cell"><dt>执行标准</dt><dd>{{ res.product.execStandard || '—' }}</dd></div>
                      <div class="spec-cell"><dt>安全类别</dt><dd>{{ res.product.safety || '—' }}</dd></div>
                    </dl>
                    <div class="care"><strong>洗涤与保养：</strong>{{ res.product.care || '请参考吊牌洗涤标识。' }}</div>
                  </div>
                </div>
              </section>

              <!-- Process Timeline -->
              <section v-if="res.batch" class="panel">
                <div class="panel-head">
                  <h2>工序时间轴</h2>
                  <span class="sub">原料 → 物流</span>
                </div>
                <div class="panel-pad">
                  <div v-if="res.batch.processes?.length" class="timeline">
                    <div
                      v-for="(p, idx) in res.batch.processes"
                      :key="p.id"
                      class="tl-item"
                      :class="{ 'is-last': idx === res.batch.processes.length - 1 }"
                    >
                      <div class="tl-date">{{ fmtDate(p.at) }}</div>
                      <div class="tl-rail"><span class="tl-dot" /></div>
                      <div class="tl-body">
                        <div class="tl-stage">{{ p.stage }}</div>
                        <div class="tl-meta">{{ p.location || '—' }}{{ p.operator ? ` · ${p.operator}` : '' }}</div>
                        <div v-if="p.note" class="tl-note">{{ p.note }}</div>
                        <a v-if="p.photoUrl" :href="p.photoUrl" target="_blank" rel="noopener" class="row-link" style="display:inline-block;margin-top:6px">查看现场照片</a>
                      </div>
                    </div>
                  </div>
                  <div v-else class="empty-state"><h3>尚未登记工序节点</h3></div>
                </div>
              </section>

              <!-- Lab Reports -->
              <section class="panel">
                <div class="panel-head">
                  <h2>检测报告</h2>
                  <span class="sub">{{ res.reports?.length || 0 }} 份</span>
                </div>
                <div class="panel-pad">
                  <template v-if="res.reports?.length">
                    <article v-for="rep in res.reports" :key="rep.id" class="report">
                      <div class="report-head">
                        <div>
                          <div class="report-title">{{ rep.title }}</div>
                          <div class="report-meta">{{ rep.lab }} · 签发 {{ fmtDate(rep.issuedAt) }}</div>
                        </div>
                        <span class="pill" :class="rep.conclusion === '合格' ? 'ok' : 'warn'">
                          <span class="dot" />{{ rep.conclusion }}
                        </span>
                      </div>
                      <p v-if="rep.standard" class="help" style="margin-top:8px">依据标准：{{ rep.standard }}</p>
                      <p v-if="rep.summary" class="help" style="margin-top:4px">{{ rep.summary }}</p>
                      <div v-if="rep.items?.length" class="report-rows">
                        <div v-for="(it, idx) in rep.items" :key="idx" class="report-row">
                          <span>{{ it.name }}</span>
                          <span class="req">{{ it.requirement }}</span>
                          <span class="verdict-chip" :class="it.pass ? 'pass' : 'fail'">
                            {{ it.result }} · {{ it.pass ? '合格' : '不合格' }}
                          </span>
                        </div>
                      </div>
                      <div v-if="rep.fileUrl" style="margin-top:10px">
                        <a :href="rep.fileUrl" target="_blank" rel="noopener" class="btn btn-secondary btn-sm">
                          <AppIcon name="file" />查看报告原件 (PDF/图片)
                        </a>
                      </div>
                    </article>
                  </template>
                  <div v-else class="empty-state"><h3>暂无关联检测报告</h3></div>
                </div>
              </section>
            </div>

            <div class="result-col">
              <!-- Logistics Trail -->
              <section v-if="res.logistics?.length" class="panel">
                <div class="panel-head">
                  <h2>流通轨迹</h2>
                  <span class="sub">{{ res.logistics.length }} 条</span>
                </div>
                <div class="panel-pad">
                  <div class="timeline">
                    <div
                      v-for="(ev, idx) in res.logistics"
                      :key="ev.id"
                      class="tl-item"
                      :class="{ 'is-last': idx === res.logistics.length - 1 }"
                    >
                      <div class="tl-date">{{ fmtDate(ev.at) }}</div>
                      <div class="tl-rail"><span class="tl-dot" /></div>
                      <div class="tl-body">
                        <div class="tl-stage">{{ LOGISTICS_LABELS[ev.type as LogisticsType] || ev.type }}</div>
                        <div class="tl-meta">{{ ev.fromLocation || '工厂' }} → {{ ev.toLocation || ev.dealerName || '仓库' }}</div>
                        <div v-if="ev.note" class="tl-note">{{ ev.note }}</div>
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              <!-- Authorized Dealer -->
              <section v-if="res.dealer" class="panel">
                <div class="panel-head">
                  <h3>授权销售门店</h3>
                  <span class="pill neutral">{{ res.dealer.level }}</span>
                </div>
                <div class="panel-pad">
                  <div class="cell-strong" style="font-size:15px">{{ res.dealer.name }}</div>
                  <p v-if="res.dealer.address" class="help" style="margin-top:6px">地址：{{ res.dealer.address }}</p>
                  <p v-if="res.dealer.contact" class="help">联系：{{ res.dealer.contact }}</p>
                  <p class="help">授权区域：{{ res.dealer.regions?.join('、') || '全国' }}</p>
                </div>
              </section>

              <!-- Batch Panel -->
              <section v-if="res.batch" class="panel">
                <div class="panel-head">
                  <h2>生产批次</h2>
                  <span class="sub mono">{{ res.batch.code }}</span>
                </div>
                <div class="panel-pad">
                  <div class="batch-facts">
                    <div class="fact"><span class="lab">生产工厂</span><span class="val">{{ res.batch.factory }}</span></div>
                    <div class="fact"><span class="lab">工厂编号</span><span class="val">{{ res.batch.factoryCode || '—' }}</span></div>
                    <div class="fact"><span class="lab">生产日期</span><span class="val">{{ fmtDate(res.batch.producedAt) }}</span></div>
                    <div class="fact"><span class="lab">批次数量</span><span class="val">{{ res.batch.quantity ? `${res.batch.quantity} 件` : '—' }}</span></div>
                    <div class="fact"><span class="lab">授权区域</span><span class="val">{{ res.batch.authorizedRegions?.join('、') || '未限制' }}</span></div>
                  </div>
                </div>
              </section>

              <!-- Code Info -->
              <section v-if="res.codeInfo" class="panel">
                <div class="panel-head"><h3>溯源码信息</h3></div>
                <div class="panel-pad">
                  <div class="detail-grid">
                    <div class="detail-cell"><span class="lab">码类型</span><span class="val">{{ res.codeInfo.kind === 'CARTON' ? '箱码' : '件码' }}</span></div>
                    <div class="detail-cell"><span class="lab">码状态</span><span class="val">{{ CODE_STATUS_META[res.codeInfo.status as CodeStatus]?.label || res.codeInfo.status }}</span></div>
                    <div class="detail-cell"><span class="lab">所属箱码</span><span class="val mono">{{ res.codeInfo.parentCode || '—' }}</span></div>
                    <div class="detail-cell"><span class="lab">激活时间</span><span class="val mono">{{ res.codeInfo.activatedAt ? fmtDate(res.codeInfo.activatedAt) : '未激活' }}</span></div>
                  </div>
                </div>
              </section>

              <!-- Appeal Box -->
              <section class="panel appeal-box">
                <h2>对结果有疑问？</h2>
                <template v-if="res.appeals?.find((a: any) => a.status !== 'RESOLVED')">
                  <p>你的申诉已提交，品牌客服正在核实处理。</p>
                </template>
                <template v-else>
                  <p>若对商品真伪或溯源码有疑问，可提交凭证申诉，企业处理结果将在此回显。</p>
                  <div v-if="res.appeals?.[0]?.reply" class="care" style="margin-top:10px">
                    <strong>上次回复：</strong>{{ res.appeals[0].reply }}
                  </div>
                  <button class="btn btn-secondary btn-block" type="button" style="margin-top:12px" @click="appealOpen = true">
                    <AppIcon name="message" />发起真伪申诉
                  </button>
                </template>
              </section>
            </div>
          </div>
        </template>
      </div>
    </main>

    <!-- Appeal Modal -->
    <AppModal :open="appealOpen" title="发起真伪申诉" sub="提交后进入品牌客服待处理列表" :theme="theme.key" @close="appealOpen = false">
      <div class="form-grid">
        <div class="field">
          <label>问题类型</label>
          <select v-model="appealForm.type">
            <option v-for="t in APPEAL_TYPES" :key="t" :value="t">{{ t }}</option>
          </select>
        </div>
        <div class="field">
          <label>联系方式 <span class="req">*</span></label>
          <input v-model="appealForm.contact" type="text" placeholder="手机号或邮箱，便于回复" />
        </div>
        <div class="field">
          <label>问题描述 <span class="req">*</span></label>
          <textarea v-model="appealForm.message" rows="3" placeholder="请描述购买渠道与异常情况" />
        </div>
        <div class="field">
          <label>上传图片凭证（可选）</label>
          <input type="file" accept="image/*" @change="onUploadAppealImg" />
          <div v-if="appealForm.images.length" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
            <img v-for="(img, i) in appealForm.images" :key="i" :src="img" style="width:56px;height:56px;object-fit:cover;border-radius:4px;border:1px solid var(--line)" />
          </div>
        </div>
      </div>
      <template #footer>
        <button class="btn btn-secondary" type="button" @click="appealOpen = false">取消</button>
        <button class="btn btn-primary" type="button" :disabled="appealSubmitting" @click="submitAppeal">
          {{ appealSubmitting ? '提交中…' : '提交申诉' }}
        </button>
      </template>
    </AppModal>
  </div>
</template>
