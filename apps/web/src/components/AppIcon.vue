<script setup lang="ts">
const ICONS: Record<string, string> = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m16.2 16.2 4.3 4.3"/>',
  scan: '<path d="M4 8.2V5.5A1.5 1.5 0 0 1 5.5 4H8"/><path d="M16 4h2.5A1.5 1.5 0 0 1 20 5.5v2.7"/><path d="M20 15.8v2.7a1.5 1.5 0 0 1-1.5 1.5H16"/><path d="M8 20H5.5A1.5 1.5 0 0 1 4 18.5v-2.7"/><path d="M4 12h16"/>',
  check: '<path d="m5 12.5 4.2 4.2L19 7"/>',
  shield: '<path d="M12 3.5 19 6v5.4c0 4.2-3 7.4-7 8.9-4-1.5-7-4.7-7-8.9V6Z"/><path d="m9 12 2 2 4-4"/>',
  alert: '<path d="M12 4.5 21 19.5H3Z"/><path d="M12 9.5v5"/><path d="M12 17.3h.01"/>',
  lock: '<rect x="5" y="10.5" width="14" height="9.5" rx="1.5"/><path d="M8.2 10.5V8a3.8 3.8 0 0 1 7.6 0v2.5"/>',
  qr: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><path d="M14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  edit: '<path d="M4 20h4.2L19 9.2 15.8 6 5 16.8Z"/><path d="m14.2 7.6 3.2 3.2"/>',
  trash: '<path d="M4.5 7h15"/><path d="M9.5 7V5h5v2"/><path d="M6.5 7 7.4 19h9.2L17.5 7"/><path d="M10 11v4M14 11v4"/>',
  arrowleft: '<path d="m14.5 6-6 6 6 6"/>',
  chevron: '<path d="m9.5 6 6 6-6 6"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  logout: '<path d="M14 5H6.5A1.5 1.5 0 0 0 5 6.5v11A1.5 1.5 0 0 0 6.5 19H14"/><path d="M17 8.5 20.5 12 17 15.5"/><path d="M10 12h10"/>',
  chart: '<path d="M4 20V4"/><path d="M4 20h16"/><rect x="7" y="12" width="3" height="5"/><rect x="12" y="8" width="3" height="9"/><rect x="17" y="5" width="3" height="12"/>',
  users: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19c.6-3 2.7-4.6 5.5-4.6s4.9 1.6 5.5 4.6"/><path d="M15.5 6.2a3.2 3.2 0 0 1 0 6.2"/><path d="M17 14.6c2.1.4 3.4 1.9 3.9 4.4"/>',
  file: '<path d="M6 3.5h7.5L19 9v11.5H6Z"/><path d="M13.5 3.5V9H19"/><path d="M9 13h6M9 16.5h6"/>',
  message: '<path d="M4.5 5.5h15v10h-9l-4 3v-3h-2Z"/>',
  download: '<path d="M12 4v10"/><path d="m8 10.5 4 4 4-4"/><path d="M5 19h14"/>',
  refresh: '<path d="M19 12a7 7 0 1 1-2.2-5.1"/><path d="M19.5 4.5V9h-4.5"/>',
  box: '<path d="M12 3.5 20 8v8l-8 4.5L4 16V8Z"/><path d="M4 8l8 4.5L20 8"/><path d="M12 12.5v8"/>',
  factory: '<path d="M4 20V10l5 3V10l5 3V6l6 4v10Z"/><path d="M7.5 16h1.5M12 16h1.5M16.5 16H18"/>',
  tag: '<path d="M11 4H4v7l9 9 7-7Z"/><circle cx="7.5" cy="7.5" r="1.4"/>',
  eye: '<path d="M2.8 12S6.2 6.5 12 6.5 21.2 12 21.2 12 18 17.5 12 17.5 2.8 12 2.8 12Z"/><circle cx="12" cy="12" r="2.8"/>',
  x: '<path d="m6 6 12 12M18 6 6 18"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  pin: '<path d="M12 21s6-5.3 6-10.3A6 6 0 0 0 6 10.7C6 15.7 12 21 12 21Z"/><circle cx="12" cy="10.5" r="2.2"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  truck: '<path d="M3 7h11v9H3z"/><path d="M14 10h4l3 3v3h-7z"/><circle cx="7.5" cy="17.5" r="1.8"/><circle cx="17.5" cy="17.5" r="1.8"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
};

defineProps<{ name: string; size?: string }>();
</script>

<template>
  <svg
    class="od-icon"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.6"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    :style="size ? { '--od-icon-size': size } : undefined"
    v-html="ICONS[name] || '<circle cx=\'12\' cy=\'12\' r=\'2\'/>'"
  />
</template>
