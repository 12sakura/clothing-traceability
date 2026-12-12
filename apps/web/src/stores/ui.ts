import { defineStore } from 'pinia';
import { ref } from 'vue';

export interface ToastItem {
  id: number;
  message: string;
  tone?: 'ok' | 'bad' | 'info';
}

export const useUiStore = defineStore('ui', () => {
  const toasts = ref<ToastItem[]>([]);
  const lang = ref<'zh' | 'en'>((localStorage.getItem('trace_lang') as 'zh' | 'en') || 'zh');
  const scannerOpen = ref(false);
  let seq = 0;

  function toast(message: string, tone: 'ok' | 'bad' | 'info' = 'ok') {
    const id = ++seq;
    toasts.value.push({ id, message, tone });
    setTimeout(() => {
      toasts.value = toasts.value.filter((t) => t.id !== id);
    }, 2800);
  }

  function toggleLang() {
    lang.value = lang.value === 'zh' ? 'en' : 'zh';
    localStorage.setItem('trace_lang', lang.value);
  }

  return { toasts, lang, scannerOpen, toast, toggleLang };
});
