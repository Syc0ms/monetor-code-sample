import type { CustomerInfo } from 'react-native-purchases';

export type Plan = 'free' | 'pro';

export type ProPeriod = 'monthly' | 'yearly' | 'lifetime';

export type GatedFeature =
  | 'receipt_ocr'
  | 'ai_coach'
  | 'csv_export'
  | 'unlimited_wallets'
  | 'spending_room'
  | 'advanced_reports'
  | 'subscription_insights'
  | 'subscription_import'
  | 'loan_tools'
  | 'custom_categories';

export const FEATURE_PLAN_REQUIREMENT: Record<GatedFeature, Plan> = {
  receipt_ocr: 'pro',
  ai_coach: 'pro',
  csv_export: 'pro',
  unlimited_wallets: 'pro',
  spending_room: 'pro',
  advanced_reports: 'pro',
  subscription_insights: 'pro',
  subscription_import: 'pro',
  loan_tools: 'pro',
  custom_categories: 'pro',
};

export const FREE_WALLET_LIMIT = 2;

export const RC_PACKAGE_IDS = {
  monthly:  ['$rc_monthly', 'monthly'],
  yearly:   ['$rc_annual', 'yearly', '$rc_yearly'],
  lifetime: ['$rc_lifetime', 'lifetime'],
} as const;

export const RC_PRODUCT_IDS = {
  monthly:  ['monetor_pro_monthly'],
  yearly:   ['monetor_pro_yearly'],
  lifetime: ['monetor_pro_lifetime'],
} as const;

export const RC_ENTITLEMENT_IDS = {
  pro: ['pro', 'Monetor Pro', 'monetor_pro'],
} as const;

export const DEV_PLAN_KEY = 'subscription:v1:dev_plan';

export type SubscriptionState = {
  plan: Plan;
  isInTrial: boolean;
  trialEndsAt: string | null;
};

export const canUseFeature = (plan: Plan, feature: GatedFeature): boolean =>
  plan === 'pro' || FEATURE_PLAN_REQUIREMENT[feature] === 'free';

export const isWithinFreeQuota = (plan: Plan, used: number, freeLimit: number): boolean =>
  plan === 'pro' || used < freeLimit;

export function deriveSubscriptionState(customerInfo: CustomerInfo): SubscriptionState {
  const active = customerInfo?.entitlements?.active ?? {};
  const proEntitlement = RC_ENTITLEMENT_IDS.pro.map((id) => active[id]).find(Boolean);
  if (!proEntitlement) return { plan: 'free', isInTrial: false, trialEndsAt: null };
  const isInTrial = proEntitlement.periodType === 'TRIAL';
  return {
    plan: 'pro',
    isInTrial,
    trialEndsAt: isInTrial ? proEntitlement.expirationDate ?? null : null,
  };
}
