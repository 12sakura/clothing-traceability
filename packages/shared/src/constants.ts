export enum UserRole {
  PLATFORM_ADMIN = 'PLATFORM_ADMIN',
  PLATFORM_OPS = 'PLATFORM_OPS',
  BRAND_ADMIN = 'BRAND_ADMIN',
  BRAND_QA = 'BRAND_QA',
  BRAND_WAREHOUSE = 'BRAND_WAREHOUSE',
  BRAND_SUPPORT = 'BRAND_SUPPORT',
  BRAND_VIEWER = 'BRAND_VIEWER',
  DEALER_USER = 'DEALER_USER',
}

export enum BrandStatus {
  ACTIVE = 'ACTIVE',
  SUSPENDED = 'SUSPENDED',
}

export enum ApplicationStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
}

export enum CodeKind {
  ITEM = 'ITEM',
  CARTON = 'CARTON',
}

export enum CodeStatus {
  UNACTIVATED = 'UNACTIVATED',
  ACTIVE = 'ACTIVE',
  FROZEN = 'FROZEN',
  VOID = 'VOID',
}

export enum LogisticsType {
  INBOUND = 'INBOUND',
  OUTBOUND = 'OUTBOUND',
  RECEIVE = 'RECEIVE',
  RETURN = 'RETURN',
}

export enum AppealStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  RESOLVED = 'RESOLVED',
}

export const ROLE_LABELS: Record<UserRole, string> = {
  [UserRole.PLATFORM_ADMIN]: '平台超级管理员',
  [UserRole.PLATFORM_OPS]: '平台运营',
  [UserRole.BRAND_ADMIN]: '品牌管理员',
  [UserRole.BRAND_QA]: '生产质检员',
  [UserRole.BRAND_WAREHOUSE]: '仓储作业员',
  [UserRole.BRAND_SUPPORT]: '客服专员',
  [UserRole.BRAND_VIEWER]: '只读访客',
  [UserRole.DEALER_USER]: '经销商账号',
};

export const CODE_STATUS_META: Record<CodeStatus, { label: string; tone: 'ok' | 'warn' | 'bad' }> = {
  [CodeStatus.ACTIVE]: { label: '正常', tone: 'ok' },
  [CodeStatus.UNACTIVATED]: { label: '未激活', tone: 'warn' },
  [CodeStatus.FROZEN]: { label: '已冻结', tone: 'bad' },
  [CodeStatus.VOID]: { label: '已作废', tone: 'bad' },
};

export const APPEAL_STATUS_META: Record<AppealStatus, { label: string; tone: 'warn' | 'info' | 'ok' }> = {
  [AppealStatus.PENDING]: { label: '待处理', tone: 'warn' },
  [AppealStatus.PROCESSING]: { label: '处理中', tone: 'info' },
  [AppealStatus.RESOLVED]: { label: '已处理', tone: 'ok' },
};

export const LOGISTICS_LABELS: Record<LogisticsType, string> = {
  [LogisticsType.INBOUND]: '生产入库',
  [LogisticsType.OUTBOUND]: '出库发货',
  [LogisticsType.RECEIVE]: '经销商收货',
  [LogisticsType.RETURN]: '退货入库',
};

export const CATEGORIES = ['大衣', '衬衫', '针织衫', '外套', '冲锋衣', '校服', '童装', '工装', '裤装', '裙装', '其他'];
export const DEALER_LEVELS = ['直营', '授权经销', '加盟', '区域总代'];
export const APPEAL_TYPES = ['疑似假货', '溯源码被涂改', '查询结果异常', '防伪码校验失败', '其他'];
export const CONCLUSION_OPTIONS = ['合格', '部分项目不合格', '不合格'];
export const PROCESS_STAGES = ['原料入库', '纺纱织造', '裁剪', '缝制', '整烫', '质检', '包装赋码', '出库物流'];

export interface RiskConfig {
  recentHours: number;
  recentThreshold: number;
  maxPinFailures: number;
  enableCrossRegionAlert: boolean;
}

export const DEFAULT_RISK_CONFIG: RiskConfig = {
  recentHours: 24,
  recentThreshold: 3,
  maxPinFailures: 5,
  enableCrossRegionAlert: true,
};

export function normalizeCode(raw: string): string {
  return String(raw ?? '').trim().toUpperCase().replace(/\s+/g, '');
}
