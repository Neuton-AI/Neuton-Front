import type { OrderStatus } from '@/features/orders/types'

const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  processing: 'Processing',
  delivered: 'Delivered',
  cancelled: 'Canceled',
}

const ORDER_STATUS_TONES = {
  processing: 'teal',
  delivered: 'success',
  cancelled: 'deleted',
} as const

export type OrderStatusTone =
  (typeof ORDER_STATUS_TONES)[keyof typeof ORDER_STATUS_TONES]

export function getOrderStatusLabel(status: OrderStatus): string {
  return ORDER_STATUS_LABELS[status]
}

export function getOrderStatusTone(status: string): OrderStatusTone | 'card' {
  const tones: Partial<Record<string, OrderStatusTone>> = ORDER_STATUS_TONES
  return tones[status] ?? 'card'
}
