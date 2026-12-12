<script setup lang="ts">
import { ref, watch, onBeforeUnmount } from 'vue';
import jsQR from 'jsqr';
import AppModal from './AppModal.vue';
import AppIcon from './AppIcon.vue';

const props = defineProps<{
  open: boolean;
  theme?: string;
  continuous?: boolean;
  demoCodes?: Array<{ code: string; label: string; tone: string }>;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'detected', code: string): void;
}>();

const videoRef = ref<HTMLVideoElement | null>(null);
const canvasRef = ref<HTMLCanvasElement | null>(null);
const manualCode = ref('');
const statusMsg = ref('正在请求摄像头权限…');
const cameraReady = ref(false);

let stream: MediaStream | null = null;
let timer: number | null = null;

function extractTraceCode(raw: string): string {
  const s = raw.trim();
  const m = s.match(/\/t\/([A-Za-z0-9-]{6,48})/i);
  if (m) return m[1].toUpperCase();
  return s.toUpperCase();
}

function stopCamera() {
  if (timer) {
    window.clearTimeout(timer);
    timer = null;
  }
  if (stream) {
    stream.getTracks().forEach((t) => {
      try { t.stop(); } catch { /* ignore */ }
    });
    stream = null;
  }
  if (videoRef.value) {
    try {
      videoRef.value.pause();
      videoRef.value.srcObject = null;
    } catch { /* ignore */ }
  }
  cameraReady.value = false;
}

async function startCamera() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    statusMsg.value = '当前浏览器不支持调用摄像头，请在下方手动输入溯源码。';
    return;
  }
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } },
      audio: false,
    });
    if (!props.open) {
      stopCamera();
      return;
    }
    if (videoRef.value) {
      videoRef.value.srcObject = stream;
      await videoRef.value.play().catch(() => {});
      cameraReady.value = true;
      startDetectLoop();
    }
  } catch (err: any) {
    statusMsg.value = `无法打开摄像头（${err?.name || '权限受限'}），请手动输入溯源码。`;
  }
}

function handleRawHit(raw: string) {
  const code = extractTraceCode(raw);
  if (!code) return;
  if (navigator.vibrate) {
    try { navigator.vibrate(60); } catch { /* ignore */ }
  }
  emit('detected', code);
  if (!props.continuous) {
    stopCamera();
    emit('close');
  }
}

function startDetectLoop() {
  const BarcodeDetectorCtor = (window as any).BarcodeDetector;
  let detector: any = null;
  if (BarcodeDetectorCtor) {
    try {
      detector = new BarcodeDetectorCtor({ formats: ['qr_code', 'code_128', 'code_39', 'ean_13'] });
    } catch {
      detector = null;
    }
  }

  const tick = async () => {
    if (!stream || !videoRef.value) return;
    try {
      if (detector) {
        const res = await detector.detect(videoRef.value);
        if (res && res.length && res[0].rawValue) {
          handleRawHit(res[0].rawValue);
          if (!props.continuous) return;
          timer = window.setTimeout(tick, 900);
          return;
        }
      } else if (canvasRef.value && videoRef.value.readyState === 4) {
        // Fallback to jsQR for iOS Safari / Firefox
        const w = videoRef.value.videoWidth;
        const h = videoRef.value.videoHeight;
        if (w > 0 && h > 0) {
          canvasRef.value.width = w;
          canvasRef.value.height = h;
          const ctx = canvasRef.value.getContext('2d');
          if (ctx) {
            ctx.drawImage(videoRef.value, 0, 0, w, h);
            const imgData = ctx.getImageData(0, 0, w, h);
            const qr = jsQR(imgData.data, w, h);
            if (qr && qr.data) {
              handleRawHit(qr.data);
              if (!props.continuous) return;
              timer = window.setTimeout(tick, 900);
              return;
            }
          }
        }
      }
    } catch {
      // ignore frame errors
    }
    timer = window.setTimeout(tick, 320);
  };
  tick();
}

function submitManual() {
  const v = manualCode.value.trim();
  if (!v) return;
  manualCode.value = '';
  handleRawHit(v);
}

watch(
  () => props.open,
  (val) => {
    if (val) {
      statusMsg.value = '正在请求摄像头权限…';
      window.setTimeout(startCamera, 100);
    } else {
      stopCamera();
    }
  },
);

onBeforeUnmount(stopCamera);
</script>

<template>
  <AppModal :open="open" title="扫码查验" sub="将吊牌二维码对准取景框（支持 BarcodeDetector 与 jsQR）" :theme="theme" @close="emit('close')">
    <div class="scanner-stage">
      <video ref="videoRef" playsinline muted />
      <canvas ref="canvasRef" hidden />
      <div v-if="cameraReady" class="scan-frame" />
      <div v-else class="scanner-msg">
        <AppIcon name="scan" />
        <div>{{ statusMsg }}</div>
      </div>
    </div>

    <div class="stack" style="margin-top: 16px">
      <div class="field">
        <label for="scan-manual-input">或手动输入溯源码</label>
        <div class="query-row">
          <input
            id="scan-manual-input"
            v-model="manualCode"
            type="text"
            autocomplete="off"
            spellcheck="false"
            placeholder="例如 CZ-WC-B2401-0007"
            @keydown.enter.prevent="submitManual"
          />
          <button class="btn btn-primary" type="button" @click="submitManual">查验</button>
        </div>
      </div>

      <div v-if="demoCodes && demoCodes.length">
        <p class="eyebrow">演示溯源码</p>
        <div class="demo-codes" style="margin-top: 8px">
          <button
            v-for="d in demoCodes"
            :key="d.code"
            type="button"
            class="demo-code"
            @click="handleRawHit(d.code)"
          >
            <span class="dot" :style="{ background: `var(--${d.tone})` }" />
            <b>{{ d.label }}</b> {{ d.code }}
          </button>
        </div>
      </div>
    </div>

    <template #footer>
      <button class="btn btn-secondary" type="button" @click="emit('close')">关闭</button>
    </template>
  </AppModal>
</template>
