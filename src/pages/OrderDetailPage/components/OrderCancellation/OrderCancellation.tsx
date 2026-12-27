import type React from 'react'
import { SheetSection } from '@/components/Sheet/Sheet'
import type { OrderDetail } from '@/features/orders/types'
import { isInventoryEnabled } from '@/lib/featureFlags'
import { formatDate, formatQuantity } from '@/lib/format'

interface IOrderCancellation {
  order: OrderDetail
}

export const OrderCancellation: React.FC<IOrderCancellation> = ({ order }) => {
  const production = order.cancellationMadeItems
    ? 'Items were made for this order.'
    : 'Nothing was made for this order.'
  const { stockAdded } = order
  const inventoryEnabled = isInventoryEnabled()
  const itemNames = new Map(order.items.map((line) => [line.id, line.name]))
  return (
    <SheetSection title="Cancellation">
      <p className="text-label text-ink-muted">{production}</p>
      {order.cancelledAt && (
        <time
          className="text-label text-ink-muted"
          dateTime={order.cancelledAt}
        >
          {formatDate(order.cancelledAt)}
        </time>
      )}
      {inventoryEnabled && stockAdded.length > 0 && (
        <div className="space-y-1 rounded-badge bg-brand-teal-soft px-3 py-2 text-label text-brand-teal-strong">
          <p className="font-semibold">Added to inventory</p>
          <ul aria-label="Finished stock added" className="list-disc ps-4">
            {stockAdded.map((stock) => (
              <li key={stock.id} className="break-words">
                {formatQuantity(stock.quantityAdded)} ×{' '}
                {itemNames.get(stock.sourceOrderItemId) ?? 'Finished item'}
              </li>
            ))}
          </ul>
        </div>
      )}
      {inventoryEnabled &&
        stockAdded.length === 0 &&
        order.cancellationMadeItems === true && (
          <p className="text-label text-ink-muted">No finished stock added.</p>
        )}
    </SheetSection>
  )
}
