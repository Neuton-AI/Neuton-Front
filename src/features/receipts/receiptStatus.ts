import type { ReceiptStatus } from '@/features/receipts/types'

const RECEIPT_STATUS_LABELS: Record<ReceiptStatus, string> = {
  pending: 'Queued',
  processing: 'Reading…',
  unverified: 'Needs review',
  verified: 'Verified',
  failed: 'Failed',
}

const RECEIPT_STATUS_TONES = {
  pending: 'card',
  processing: 'teal',
  unverified: 'card',
  verified: 'success',
  failed: 'danger',
} as const

export type ReceiptStatusTone =
  (typeof RECEIPT_STATUS_TONES)[keyof typeof RECEIPT_STATUS_TONES]

export const RECEIPT_STATUS_PILL_STYLES: Record<ReceiptStatus, string> = {
  pending: 'bg-surface-cream-strong text-ink-muted',
  processing: 'bg-brand-amber/20 text-ink',
  unverified: 'bg-brand-amber/20 text-ink',
  verified: 'bg-brand-teal/20 text-ink',
  failed: 'bg-semantic-error/15 text-ink',
}

export function getReceiptStatusLabel(status: ReceiptStatus): string {
  return RECEIPT_STATUS_LABELS[status]
}

export function getReceiptStatusTone(
  status: string,
): ReceiptStatusTone | 'card' {
  const tones: Partial<Record<string, ReceiptStatusTone>> = RECEIPT_STATUS_TONES
  return tones[status] ?? 'card'
}
