import { useQuery } from '@tanstack/react-query';
import { apiFetch, ApiError } from '@/lib/api';

export const planUsagePath = '/profile?tab=shop&view=plan';

export type Capacity = { used: number; reserved: number; limit: number };
export type PaidPlan = 'solo' | 'team';
export type CheckoutOptions = {
  availablePlans: PaidPlan[];
  open: { id: string; plan: PaidPlan; confirmationPending: boolean } | null;
};
export type PortalOptions = { cancellationAt: string | null; paymentReviewAt: string | null };
export type UpgradeOptions = { available: boolean; status: 'idle' | 'confirming' | 'declined' };
export type DowngradeOptions = {
  status: 'available' | 'confirming' | 'scheduled' | 'renewing' | 'failed' | 'conflict' | 'locked';
  effectiveAt: string;
};
type ShopUsage = {
  plan: 'free' | 'solo' | 'team';
  canManageBilling: boolean;
  recipes: Capacity;
  receipts: Capacity & { resetsAt: string };
  checkout?: CheckoutOptions;
  portal?: PortalOptions;
  upgrade?: UpgradeOptions;
  downgrade?: DowngradeOptions;
};

export function useShopUsage(userId: string, shopId: string) {
  return useQuery({
    queryKey: ['billing-usage', userId, shopId],
    queryFn: ({ signal }) => apiFetch<ShopUsage>('/billing/usage', { userId, shopId, signal }),
    staleTime: 0,
    refetchInterval: ({ state: { data } }) => {
      if (data?.checkout?.open?.confirmationPending || data?.upgrade?.status === 'confirming') return 3000;
      if (data?.downgrade?.status === 'confirming' || data?.downgrade?.status === 'renewing') return 3000;
      if (data?.portal?.paymentReviewAt) return 15_000;
      return false;
    },
  });
}

export function formatUsageReset(value: string, timeZone?: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const options: Intl.DateTimeFormatOptions = {
    month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
  };
  try {
    return new Intl.DateTimeFormat(undefined, { ...options, timeZone }).format(date);
  } catch {
    return new Intl.DateTimeFormat(undefined, { ...options, timeZone: 'UTC' }).format(date);
  }
}

export function isQuotaRejection(error: unknown): error is ApiError & { status: 409; code: 'QUOTA_EXCEEDED' } {
  return error instanceof ApiError && error.status === 409 && error.code === 'QUOTA_EXCEEDED';
}

export function quotaRejectionMessage(error: ApiError) {
  const details = error.details as { resource?: unknown; limit?: unknown; resetsAt?: unknown } | null | undefined;
  const label = details?.resource === 'receipts' ? 'Monthly receipt limit'
    : details?.resource === 'recipes' ? 'Recipe limit' : 'Shop limit';
  const limit = typeof details?.limit === 'number' && Number.isInteger(details.limit) && details.limit > 0
    ? ` (${details.limit})` : '';
  const reset = details?.resource === 'receipts' && typeof details.resetsAt === 'string'
    ? formatUsageReset(details.resetsAt) : null;
  return `${label} reached${limit}.${reset ? ` Resets ${reset}.` : ''}`;
}
