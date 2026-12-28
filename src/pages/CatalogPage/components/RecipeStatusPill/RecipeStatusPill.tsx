import type React from 'react'
import {
  type CatalogStatus,
  CatalogStatusTag,
} from '../CatalogStatusTag/CatalogStatusTag'

export const RecipeStatusPill: React.FC<{
  status: CatalogStatus | undefined
}> = ({ status }) => {
  if (!status) return null
  return <CatalogStatusTag status={status} />
}
