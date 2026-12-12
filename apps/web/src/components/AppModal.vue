<script setup lang="ts">
import { ref, watch } from 'vue';
import AppIcon from './AppIcon.vue';

const props = defineProps<{
  open: boolean;
  title: string;
  sub?: string;
  wide?: boolean;
  theme?: string;
}>();

const emit = defineEmits<{ (e: 'close'): void }>();
const dialogRef = ref<HTMLDialogElement | null>(null);

watch(
  () => props.open,
  (val) => {
    const el = dialogRef.value;
    if (!el) return;
    if (val && !el.open) el.showModal();
    if (!val && el.open) el.close();
  },
  { immediate: true },
);

function onBackdrop(e: MouseEvent) {
  if (e.target === dialogRef.value) emit('close');
}
</script>

<template>
  <dialog
    ref="dialogRef"
    class="modal"
    :class="{ 'modal-wide': wide }"
    :data-theme="theme || 'atelier'"
    @click="onBackdrop"
    @cancel.prevent="emit('close')"
  >
    <div class="modal-inner">
      <div class="dialog-head">
        <div>
          <h2>{{ title }}</h2>
          <p v-if="sub" class="sub">{{ sub }}</p>
        </div>
        <button class="btn btn-icon btn-sm" type="button" aria-label="关闭" @click="emit('close')">
          <AppIcon name="x" />
        </button>
      </div>
      <div class="dialog-body">
        <slot />
      </div>
      <div v-if="$slots.footer" class="dialog-foot">
        <slot name="footer" />
      </div>
    </div>
  </dialog>
</template>
