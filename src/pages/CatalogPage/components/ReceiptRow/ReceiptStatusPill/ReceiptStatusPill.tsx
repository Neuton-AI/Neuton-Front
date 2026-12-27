import type React from 'react'
import {
  type CatalogStatus,
  CatalogStatusTag,
} from '../../CatalogStatusTag/CatalogStatusTag'

export const ReceiptStatusPill: React.FC<{ status: CatalogStatus }> = ({
  status,
}) => {
  return <CatalogStatusTag status={status} />
}
