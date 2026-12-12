<script setup lang="ts">
import { useUiStore } from '@/stores/ui';
import AppIcon from './AppIcon.vue';

const ui = useUiStore();
</script>

<template>
  <div id="toast-region" class="toast-region" aria-live="polite" aria-atomic="true">
    <div v-for="t in ui.toasts" :key="t.id" class="toast" :class="t.tone ? `tone-${t.tone}` : ''">
      <span class="od-icon-wrap">
        <AppIcon :name="t.tone === 'bad' ? 'alert' : 'check'" />
      </span>
      <span>{{ t.message }}</span>
    </div>
  </div>
</template>
