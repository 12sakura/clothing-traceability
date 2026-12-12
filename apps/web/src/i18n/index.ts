import { useUiStore } from '@/stores/ui';

const dict = {
  zh: {
    verifyNav: '验真查询',
    brandsNav: '入驻品牌',
    applyNav: '品牌入驻',
    adminEntry: '企业入口',
    scanBtn: '扫码查验',
    inputCodeBtn: '输入溯源码',
    verifyBtn: '查验',
    heroTitle1: '扫码，',
    heroTitleEm: '追溯',
    heroTitle2: '这件衣服的来路',
    heroLead: '从原料产地、生产工序、质检报告到渠道流向，每一件入驻品牌成衣都有独立数字护照。',
    inputLabel: '输入吊牌上的溯源码',
    inputHelp: '字母不区分大小写，手机相机或微信扫一扫可直接跳转查验。',
    demoTitle: '演示溯源码（点击体验）',
    reQuery: '重新查询',
    appealBtn: '发起真伪申诉',
  },
  en: {
    verifyNav: 'Verify',
    brandsNav: 'Brands',
    applyNav: 'Join Platform',
    adminEntry: 'Console',
    scanBtn: 'Scan QR',
    inputCodeBtn: 'Enter Code',
    verifyBtn: 'Verify',
    heroTitle1: 'Scan & ',
    heroTitleEm: 'Trace',
    heroTitle2: 'Every Garment Origin',
    heroLead: 'From raw materials and craftsmanship to lab reports and distribution trails, every garment carries a unique digital passport.',
    inputLabel: 'Enter Trace Code on Hangtag',
    inputHelp: 'Case-insensitive. Or scan QR directly with your phone camera.',
    demoTitle: 'Demo Trace Codes',
    reQuery: 'Verify Another',
    appealBtn: 'Submit Authenticity Appeal',
  },
};

export function useI18n() {
  const ui = useUiStore();
  function t(key: keyof typeof dict.zh): string {
    return dict[ui.lang][key] || dict.zh[key];
  }
  return { t, ui };
}
