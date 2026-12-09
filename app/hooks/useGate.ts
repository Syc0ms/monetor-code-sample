import { useCallback } from 'react';

import { usePurchases } from '@/contexts/PurchasesContext';
import {
  canUseFeature,
  GatedFeature,
  isWithinFreeQuota,
} from '@/types/subscription';

type QuotaOptions = {
  feature: GatedFeature;
  used: number;
  freeLimit: number;
};

export function useGate(feature: GatedFeature) {
  const { plan, isLoading, openPaywall } = usePurchases();
  const allowed = canUseFeature(plan, feature);

  return {
    allowed,
    isLoading,
    triggerPaywall: useCallback(() => {
      void openPaywall(feature);
    }, [feature, openPaywall]),
  };
}

export function useGateQuota({ feature, used, freeLimit }: QuotaOptions): {
  allowed: boolean;
  isLoading: boolean;
  remaining: number;
  triggerPaywall: () => void;
} {
  const { plan, isLoading, openPaywall } = usePurchases();
  const remaining = Math.max(freeLimit - used, 0);
  const allowed = isWithinFreeQuota(plan, used, freeLimit);

  return {
    allowed,
    isLoading,
    remaining,
    triggerPaywall: useCallback(() => {
      void openPaywall(feature);
    }, [feature, openPaywall]),
  };
}
