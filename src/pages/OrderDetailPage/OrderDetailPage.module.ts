import { useSheetClose } from "@/components/Sheet/Sheet.module";
import {
  useAuth,
  useCurrentShop,
  useShopMemberships,
} from "@/features/auth/auth";
import {
  useMarkOrderDelivered,
  useOrder,
  useOrderForEdit,
  useUndoOrderDelivery,
} from "@/features/orders/ordersApi";
import { ApiError } from "@/lib/api";
import { toNumber } from "@/lib/format";
import { useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useOrderCancellation } from "./components/CancelOrderDialog/useOrderCancellation";

export function useOrderDetailPage() {
  const { id = "" } = useParams();

  const location = useLocation();

  const navigate = useNavigate();

  const { user, userId } = useAuth();

  const { memberships, activeShopId, hasPermission } = useShopMemberships(user?.id);

  const shop = useCurrentShop(memberships, activeShopId);

  const orderQuery = useOrder(userId, activeShopId, id);

  const sourceOrder = orderQuery.data?.order;
  const isActiveShopOrder = sourceOrder?.shopId === activeShopId;
  const canEdit = isActiveShopOrder && hasPermission("orders.edit");
  const canMarkDelivered = isActiveShopOrder && hasPermission("orders.mark_delivered");
  const canUndoDelivery = isActiveShopOrder && hasPermission("orders.undo_delivery");
  const canCancel = isActiveShopOrder && hasPermission("orders.cancel");
  const canViewPayments = isActiveShopOrder && hasPermission("payments.view");
  const canRecordPayment = canViewPayments && hasPermission("payments.record");
  const canRecordRefund = canViewPayments && hasPermission("payments.record_refund");
  const order = sourceOrder
    ? {
        ...sourceOrder,
        items: sourceOrder.items.map((item) => ({
          ...item,
          lineTotal: toNumber(item.quantity) * toNumber(item.unitPrice),
        })),
      }
    : null;

  const markOrder = useMarkOrderDelivered(userId, activeShopId);
  const undoOrder = useUndoOrderDelivery(userId, activeShopId);
  const [confirmingUndo, setConfirmingUndo] = useState(false);
  const [undoConflict, setUndoConflict] = useState(false);
  const undoRequest = useRef<{ id: string; baseVersion: number; mutationId: string; version: number } | null>(null);
  const undoSnapshot = useOrderForEdit(userId, activeShopId, id, confirmingUndo && canUndoDelivery);
  const undoBaseVersion = undoSnapshot.data?.syncVersion;
  const canConfirmUndo = undoSnapshot.data?.order.status === "delivered" &&
    Number.isSafeInteger(undoBaseVersion) && !undoSnapshot.isFetching && !undoConflict && !undoSnapshot.error;
  const undoError = undoOrder.error ?? undoSnapshot.error;
  const undoMessage = undoError?.message ?? (undoSnapshot.data && !undoSnapshot.isFetching && !canConfirmUndo
    ? "This order changed. Close this dialog and reopen it before retrying."
    : null);

  const openUndo = () => {
    if (!canUndoDelivery || order?.status !== "delivered") return;
    undoOrder.reset();
    undoRequest.current = null;
    setUndoConflict(false);
    setConfirmingUndo(true);
  };
  const closeUndo = () => {
    if (!undoOrder.isPending) setConfirmingUndo(false);
  };
  const confirmUndo = async () => {
    if (!canUndoDelivery || !canConfirmUndo || undoBaseVersion === undefined || undoOrder.isPending) return;
    const request = undoRequest.current ?? {
      id, baseVersion: undoBaseVersion, mutationId: crypto.randomUUID(),
      version: Math.max(Date.now(), undoBaseVersion + 1),
    };
    undoRequest.current = request;
    try {
      await undoOrder.mutateAsync({ ...request, body: { confirmedMarkedByMistake: true } });
      setConfirmingUndo(false);
    } catch (error) {
      if (error instanceof ApiError && (error.status === 409 || error.status === 404)) {
        setUndoConflict(true);
      }
    }
  };

  const cancellation = useOrderCancellation(userId, activeShopId, id, sourceOrder, canCancel,
    () => navigate("/orders", { replace: true }));

  /** Kept apart from the load error: a failed transition belongs next to its
   *  button, not in the slot whose retry only refetches the order. */
  const [markError, setMarkError] = useState<string | null>(null);

  const loading = orderQuery.isLoading && !order;

  const error = orderQuery.error
    ? orderQuery.error instanceof Error
      ? orderQuery.error.message
      : "Could not load the order."
    : null;

  const retry = () => {
    void orderQuery.refetch();
  };

  const currency = shop?.currency ?? "USD";

  const close = useSheetClose("/orders");

  const justSaved =
    (location.state as { fresh?: boolean } | null)?.fresh === true;

  /**
   * The transition response carries the status and the refetch brings back
   * the full detail. The sheet flips immediately after a successful delivery.
   */
  const markDelivered = async () => {
    if (!canMarkDelivered || !userId || !activeShopId || !id || markOrder.isPending || order?.status !== "processing") {
      return;
    }

    setMarkError(null);
    try {
      await markOrder.mutateAsync({ id });
    } catch (cause) {
      setMarkError(
        cause instanceof Error
          ? cause.message
          : "Could not mark the order delivered.",
      );
    }
  };

  const canViewFinancials = isActiveShopOrder && hasPermission("orders.view_profit");
  const netProfit = order?.netProfit;
  let profit: { amount: number; marginPercent: number } | null = null;
  if (canViewFinancials && typeof netProfit === "number" && Number.isFinite(netProfit)) {
    const orderTotal = toNumber(order?.totalAmount);
    profit = { amount: netProfit, marginPercent: orderTotal > 0 ? netProfit / orderTotal * 100 : 0 };
  }
  const productionCost = canViewFinancials ? order?.totalCost : undefined;

  const markOrderPending = markOrder.isPending;
  return {
    userId,
    activeShopId,
    shop,
    order,
    markError,
    confirmingUndo: confirmingUndo && canUndoDelivery,
    openUndo,
    closeUndo,
    confirmUndo,
    canConfirmUndo,
    undoMessage,
    undoPending: undoOrder.isPending,
    cancellation,
    loading,
    error,
    retry,
    currency,
    close,
    justSaved,
    markDelivered,
    canEdit,
    canViewPayments,
    canRecordPayment,
    canRecordRefund,
    canMarkDelivered,
    canUndoDelivery,
    canCancel,
    edit: () => navigate(`/orders/${id}/edit`, { state: { fromOrderDetail: true } }),
    profit,
    productionCost,
    markOrderPending,
  };
}
export type OrderDetailPageModel = ReturnType<typeof useOrderDetailPage>;
