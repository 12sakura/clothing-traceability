export type ThemeKey = 'atelier' | 'school' | 'outdoor' | 'kids' | 'workwear';

export interface ThemeMeta {
  key: ThemeKey;
  name: string;
  en: string;
  font: 'serif' | 'sans';
  audience: string;
  note: string;
  word: string;
  swatches: [string, string, string, string];
  bandInk: string;
  themeColor: string;
}

export const THEMES: ThemeMeta[] = [
  {
    key: 'atelier',
    name: '时装档案',
    en: 'Atelier',
    font: 'serif',
    audience: '高端成衣 · 设计师品牌',
    note: '墨黑、骨白与樱桃红，衬线大字、细线和印章，像一本成衣档案。',
    word: '成衣',
    swatches: ['#0d1013', '#f6f7f8', '#b0201f', '#cdb891'],
    bandInk: '#f4f3ef',
    themeColor: '#0d1013',
  },
  {
    key: 'school',
    name: '校园校服',
    en: 'Campus',
    font: 'sans',
    audience: '校服 · 园服 · 学院制服',
    note: '学院藏青与麦穗黄，徽章式标签和清晰大字，亲和但不幼稚。',
    word: '校服',
    swatches: ['#12213a', '#f7f8fa', '#1f3a5f', '#e6b422'],
    bandInk: '#f4f6f9',
    themeColor: '#12213a',
  },
  {
    key: 'outdoor',
    name: '山野户外',
    en: 'Field',
    font: 'sans',
    audience: '户外 · 运动 · 机能服',
    note: '石墨黑、雾灰与信号橙，等宽数据、斜切和网格，硬朗耐看。',
    word: '装备',
    swatches: ['#14171a', '#eef1f2', '#b83a0c', '#ff8a4c'],
    bandInk: '#f5f6f6',
    themeColor: '#14171a',
  },
  {
    key: 'kids',
    name: '柔软童装',
    en: 'Little',
    font: 'sans',
    audience: '童装 · 亲子装',
    note: '奶油白、珊瑚与薄荷，大圆角、柔和阴影和宽松触控，轻松可亲。',
    word: '童装',
    swatches: ['#fdf6ec', '#ffffff', '#c94f3d', '#7fbfa8'],
    bandInk: '#3a3230',
    themeColor: '#fdf6ec',
  },
  {
    key: 'workwear',
    name: '工装现场',
    en: 'Workshop',
    font: 'sans',
    audience: '工装 · 职业装 · 劳保服',
    note: '石板灰、炭黑与安全黄，工业网格、方角标签和粗体字，直接耐用。',
    word: '工装',
    swatches: ['#23272b', '#ffffff', '#f2c200', '#8a6a00'],
    bandInk: '#f4f5f5',
    themeColor: '#23272b',
  },
];

export function themeByKey(key?: string | null): ThemeMeta {
  return THEMES.find((t) => t.key === key) || THEMES[0];
}
