import type React from 'react'
import { DocumentSourceCarousel } from '@/components/DocumentSourceCarousel/DocumentSourceCarousel'
import { IconReceipt } from '@/components/icons'
import { SheetSection } from '@/components/Sheet/Sheet'
import type { ReceiptDetailPageModel } from '../../ReceiptDetailPage.module'

type Receipt = NonNullable<ReceiptDetailPageModel['receipt']>

interface IReceiptScan {
  receipt: Receipt
  userId: string | null
  shopId: string | null
}

export const ReceiptScan: React.FC<IReceiptScan> = ({
  receipt,
  userId,
  shopId,
}) => {
  const { sources } = receipt
  return (
    <div className="shrink-0">
      <SheetSection title="Original scan">
        {sources.length ? (
          <DocumentSourceCarousel
            key={receipt.id}
            userId={userId}
            shopId={shopId}
            sources={sources}
          />
        ) : (
          <div className="flex flex-col items-center gap-2 px-6 text-center">
            <IconReceipt className="h-7 w-7 text-ink-muted-soft" />
            <p className="text-label text-ink-muted">
              No original scan is available.
            </p>
          </div>
        )}
      </SheetSection>
    </div>
  )
}
