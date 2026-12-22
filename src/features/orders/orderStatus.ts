import type { OrderStatus } from '@/features/orders/types';

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  processing: 'Processing',
  delivered: 'Delivered',
  cancelled: 'Canceled',
};

export const ORDER_STATUS_TONES = {
  processing: 'teal',
  delivered: 'success',
  cancelled: 'deleted',
} as const;

export type OrderStatusTone = (typeof ORDER_STATUS_TONES)[keyof typeof ORDER_STATUS_TONES];

export function getOrderStatusLabel(status: OrderStatus): string {
  return ORDER_STATUS_LABELS[status];
}

export function getOrderStatusTone(status: OrderStatus): OrderStatusTone | 'card' {
  return ORDER_STATUS_TONES[status] ?? 'card';
}
