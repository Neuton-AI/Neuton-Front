import { useQueryClient } from '@tanstack/react-query'
import {
  type FormEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { validateFields } from '@/components/FormFields/schema'
import {
  useAuth,
  useCurrentShop,
  useShopMemberships,
} from '@/features/auth/auth'
import {
  useCreateOrder,
  useOrderForEdit,
  useUpdateOrder,
} from '@/features/orders/ordersApi'
import { orderReviewDetails } from '@/features/orders/reviewConflict'
import type {
  OrderEditSnapshot,
  UpdateOrderBody,
} from '@/features/orders/types'
import { recipesKeys } from '@/features/recipes/keys'
import { syncDocuments } from '@/features/sync/engine'
import { scopeFor } from '@/features/sync/types'
import { ApiError } from '@/lib/api'
import { runInBackground } from '@/lib/runInBackground'
import {
  earlyDeliveryDateMessage,
  orderDateTimestamp,
  validOrderDate,
} from './orderForm'
import { useOrderDraft } from './useOrderDraft'
import { useOrderForm } from './useOrderForm'

export function useNewOrderEntry() {
  const { user, loading } = useAuth()
  const { hasPermission, loading: shopsLoading } = useShopMemberships(user?.id)
  return {
    loading: loading || shopsLoading,
    canCreate: hasPermission('orders.create'),
  }
}

export function useEditOrderEntry() {
  const { id = '' } = useParams()
  const { user, userId, sessionId, loading } = useAuth()
  const {
    activeShopId,
    hasPermission,
    loading: shopsLoading,
  } = useShopMemberships(user?.id)
  const canEdit = hasPermission('orders.edit')
  const query = useOrderForEdit(userId, activeShopId, id, canEdit)
  let message = 'Only processing orders can be edited.'
  if (!canEdit)
    message = 'You don’t have permission to edit orders in this shop.'
  else if (query.error) message = query.error.message
  return {
    loading: loading || shopsLoading || (canEdit && query.isPending),
    snapshot:
      canEdit &&
      query.data?.order.shopId === activeShopId &&
      query.data.order.status === 'processing'
        ? query.data
        : undefined,
    editorKey: JSON.stringify([sessionId, activeShopId, id]),
    message,
    retry:
      canEdit && query.error
        ? () => {
            runInBackground(query.refetch())
          }
        : undefined,
    detailPath: `/orders/${id}`,
  }
}

export function useNewOrderPage(edit?: OrderEditSnapshot) {
  const { user, userId, sessionId, loading: authLoading } = useAuth()
  const {
    memberships,
    activeShopId,
    hasPermission,
    loading: shopsLoading,
  } = useShopMemberships(user?.id)
  const shop = useCurrentShop(memberships, activeShopId)
  const scope = JSON.stringify([userId, activeShopId, edit?.order.id])
  const activeScope = useRef({ scope, sessionId })
  if (
    activeScope.current.scope !== scope ||
    activeScope.current.sessionId !== sessionId
  ) {
    activeScope.current = { scope, sessionId }
  }
  const scopeToken = activeScope.current
  const draft = useOrderDraft(userId, activeShopId, edit?.order)
  const form = useOrderForm(scope, shop, edit?.order)
  const navigate = useNavigate()
  const state: unknown = useLocation().state
  const fromOrderDetail = Boolean(
    state &&
      typeof state === 'object' &&
      'fromOrderDetail' in state &&
      state.fromOrderDetail === true,
  )
  const returnToOrder = (id: string) => {
    if (fromOrderDetail) navigate(-1)
    else navigate(`/orders/${id}`, { replace: true })
  }
  const createOrder = useCreateOrder(userId, activeShopId)
  const updateOrder = useUpdateOrder(userId, activeShopId)
  const queryClient = useQueryClient()
  const submitting = useRef<typeof scopeToken | null>(null)
  const lastUpdate = useRef<{
    signature: string
    mutationId: string
    version: number
  } | null>(null)
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const [review, setReview] = useState<{
    token: typeof scopeToken
    revision: string
  } | null>(null)
  const revision = JSON.stringify([
    draft.revision,
    form.formValues,
    shop?.timezone,
    shop?.currency,
  ])
  const cancelReview = useCallback(() => {
    setReview(null)
  }, [])
  const [failure, setFailure] = useState({ scope, message: '' })
  const submitError = failure.scope === scope ? failure.message : ''
  const setError = (message: string) => {
    setFailure({ scope, message })
  }
  const reviewOpen =
    review?.token === scopeToken && review.revision === revision
  if (review && !reviewOpen) {
    setReview(null)
    if (review.token === scopeToken)
      setError('The order changed. Review the updated items and save again.')
  }
  const fee = Number(form.formValues.deliveryFee)
  const safeFee = Number.isFinite(fee) && fee >= 0 ? fee : 0
  const { orderDate, deliveryDate } = form.formValues
  const datesAreValid =
    validOrderDate(orderDate) &&
    (validOrderDate(deliveryDate) ||
      Boolean(edit && !deliveryDate && !form.initialValues.deliveryDate))
  const datesChanged =
    !edit ||
    orderDate !== form.initialValues.orderDate ||
    deliveryDate !== form.initialValues.deliveryDate
  const deliveryDateError =
    datesChanged && datesAreValid && deliveryDate && deliveryDate < orderDate
      ? earlyDeliveryDateMessage
      : ''
  function saveValidationError(): string | null {
    if (draft.availableCount === 0) {
      return 'No available items to save'
    }
    const invalidField = Object.values(
      validateFields(form.fields, form.formValues),
    )[0]
    if (invalidField) {
      return invalidField
    }
    if (
      !/^(?:0|[1-9]\d{0,7})(?:\.[0-9]{1,2}|)$/.test(form.formValues.deliveryFee)
    ) {
      return 'Enter a valid delivery fee with at most two decimal places.'
    }
    if (!datesAreValid) {
      return 'Enter valid order and delivery dates.'
    }
    if (deliveryDateError) {
      return ''
    }
    if (draft.lines.some((line) => line.pricingPending)) {
      return 'Recipe pricing requires a synced costing snapshot.'
    }
    return null
  }

  function buildOrderUpdate(
    confirmedUnavailableRecipeIds?: string[],
  ): UpdateOrderBody {
    const values = form.formValues
    const body: UpdateOrderBody = {
      deliveryFee: values.deliveryFee,
      items: draft.lines.map((line) =>
        line.lineId
          ? { lineId: line.lineId, quantity: line.quantity }
          : {
              recipeId: line.recipeId,
              quantity: line.quantity,
              expectedUnitPrice: line.unitPrice,
            },
      ),
      ...(confirmedUnavailableRecipeIds
        ? { confirmedUnavailableRecipeIds }
        : {}),
    }
    if (values.customerName.trim() !== form.initialValues.customerName) {
      body.customerName = values.customerName.trim()
    }
    if (
      values.destinationAddress.trim() !== form.initialValues.destinationAddress
    ) {
      body.destinationAddress = values.destinationAddress.trim()
    }
    if (orderDate !== form.initialValues.orderDate) {
      body.orderDate = orderDateTimestamp(orderDate, shop?.timezone ?? 'UTC')
    }
    if (deliveryDate !== form.initialValues.deliveryDate) {
      body.deliveryDate = deliveryDate || null
    }
    return body
  }

  function applyOrderSaveFailure(
    cause: unknown,
    userId: string,
    activeShopId: string,
  ) {
    const corrections = orderReviewDetails(cause)
    if (corrections) draft.applyReview(corrections)
    const noAvailable =
      cause instanceof ApiError &&
      cause.status === 409 &&
      cause.code === 'NO_AVAILABLE_ITEMS'
    if (corrections || noAvailable) {
      const partition = scopeFor(userId, activeShopId)
      runInBackground(
        syncDocuments(
          partition,
          { userId, shopId: activeShopId },
          { force: true, queueIfRunning: true, sessionId },
        )
          .catch(() => undefined)
          .then(() => {
            if (activeScope.current !== scopeToken) return
            return queryClient.invalidateQueries({
              queryKey: recipesKeys.recipes(activeShopId),
            })
          }),
      )
    }
    if (noAvailable) {
      setError('No available items to save')
    } else {
      setError(
        cause instanceof Error ? cause.message : 'Could not save the order.',
      )
    }
  }

  const save = async (confirmedUnavailableRecipeIds?: string[]) => {
    if (
      !hasPermission(edit ? 'orders.edit' : 'orders.create') ||
      !userId ||
      !activeShopId ||
      draft.lines.length === 0 ||
      submitting.current === scopeToken
    ) {
      return
    }
    const validationError = saveValidationError()
    if (validationError !== null) {
      setError(validationError)
      return
    }
    setError('')
    if (draft.unavailableIds.length > 0 && !confirmedUnavailableRecipeIds) {
      setReview({ token: scopeToken, revision })
      return
    }
    submitting.current = scopeToken
    try {
      const values = form.formValues
      if (edit) {
        const body = buildOrderUpdate(confirmedUnavailableRecipeIds)
        const signature = JSON.stringify([scope, edit.syncVersion, body])
        if (lastUpdate.current?.signature !== signature) {
          lastUpdate.current = {
            signature,
            mutationId: crypto.randomUUID(),
            version: Math.max(Date.now(), edit.syncVersion + 1),
          }
        }
        const { mutationId, version } = lastUpdate.current
        await updateOrder.mutateAsync({
          id: edit.order.id,
          body,
          baseVersion: edit.syncVersion,
          mutationId,
          version,
        })
        if (mounted.current && activeScope.current === scopeToken)
          returnToOrder(edit.order.id)
        return
      }
      const result = await createOrder.mutateAsync({
        customerName: values.customerName.trim(),
        destinationAddress: values.destinationAddress.trim(),
        orderDate: orderDateTimestamp(
          values.orderDate,
          shop?.timezone ?? 'UTC',
        ),
        deliveryDate: values.deliveryDate,
        deliveryFee: values.deliveryFee,
        items: draft.lines.map((line) => ({
          recipeId: line.recipeId,
          quantity: line.quantity,
          expectedUnitPrice: line.unitPrice,
        })),
        ...(confirmedUnavailableRecipeIds
          ? { confirmedUnavailableRecipeIds }
          : {}),
      })
      if (!mounted.current || activeScope.current !== scopeToken) return
      draft.clear()
      navigate(`/orders/${result.order.id}`, { state: { fresh: true } })
    } catch (cause) {
      if (!mounted.current || activeScope.current !== scopeToken) return
      applyOrderSaveFailure(cause, userId, activeShopId)
    } finally {
      if (submitting.current === scopeToken) submitting.current = null
    }
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (reviewOpen) return
    return save()
  }
  const confirmReview = () => {
    if (!reviewOpen) return
    cancelReview()
    return save(draft.unavailableIds)
  }
  const itemsError = submitError || draft.error?.message
  return {
    ...form,
    ...draft,
    authLoading,
    shopsLoading,
    activeShopId,
    draftScope: scope,
    currency: shop?.currency ?? 'USD',
    itemsError,
    deliveryDateError,
    draftDeliveryFee: safeFee,
    submit,
    reviewOpen,
    cancelReview,
    confirmReview,
    createOrderPending: createOrder.isPending || updateOrder.isPending,
    handleBack: () => {
      if (edit) returnToOrder(edit.order.id)
      else navigate('/orders')
    },
  }
}
export type NewOrderPageModel = ReturnType<typeof useNewOrderPage>

export function useNewOrderLayout(edit?: OrderEditSnapshot) {
  const model = useNewOrderPage(edit)
  const [discardScope, setDiscardScope] = useState<string | null>(null)
  const confirmDiscard =
    discardScope !== null && discardScope === model.draftScope
  const closeRef = useRef<HTMLButtonElement>(null)
  const saveRef = useRef<HTMLButtonElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const restoreSaveFocus = useRef(false)
  useLayoutEffect(() => {
    if (contentRef.current)
      contentRef.current.inert = confirmDiscard || model.reviewOpen
    if (model.reviewOpen) restoreSaveFocus.current = true
    if (
      !confirmDiscard &&
      !model.reviewOpen &&
      !model.createOrderPending &&
      restoreSaveFocus.current
    ) {
      restoreSaveFocus.current = false
      saveRef.current?.focus({ preventScroll: true })
    }
  }, [confirmDiscard, model.reviewOpen, model.createOrderPending])
  useEffect(() => {
    restoreSaveFocus.current = false
  }, [model.draftScope])
  const cancelDiscard = () => {
    setDiscardScope(null)
    if (contentRef.current) contentRef.current.inert = false
    closeRef.current?.focus()
  }
  const close = () => {
    if (model.createOrderPending) return
    if (model.formDirty || model.itemsDirty) {
      setDiscardScope(model.draftScope)
      return
    }
    model.handleBack()
  }
  const discard = () => {
    model.clear()
    model.handleBack()
  }
  return {
    model,
    confirmDiscard,
    closeRef,
    saveRef,
    contentRef,
    cancelDiscard,
    close,
    discard,
  }
}
