import { useSheetClose } from "@/components/Sheet/Sheet.module";
import {
  useAuth,
  useCurrentShop,
  useShopMemberships,
} from "@/features/auth/auth";
import { useReceipt, useVerifyReceipt } from "@/features/receipts/receiptsApi";
import type { VerifyReceiptBody } from "@/features/receipts/types";
import { useState } from "react";
import { useParams } from "react-router-dom";

export function useReceiptDetailPage() {
  const { id = "" } = useParams();

  const { user, userId } = useAuth();

  const { memberships, activeShopId, hasPermission } = useShopMemberships(user?.id);

  const shop = useCurrentShop(memberships, activeShopId);

  const receiptQuery = useReceipt(userId, activeShopId, id);

  const receipt = receiptQuery.data?.receipt ?? null;

  const verifyMutation = useVerifyReceipt(userId, activeShopId);

  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [correctedQuantities, setCorrectedQuantities] = useState<Record<string, string>>({});

  const loading = receiptQuery.isLoading && !receipt;

  const error = receiptQuery.error
    ? receiptQuery.error instanceof Error
      ? receiptQuery.error.message
      : "Could not load the receipt."
    : null;

  const currency = shop?.currency ?? "USD";

  const close = useSheetClose("/catalog?tab=receipts");

  const isDraft = receipt?.status === "unverified";
  const canEditDraft = isDraft && hasPermission("receipts.edit_draft");
  const canVerify = isDraft && hasPermission("receipts.verify");


  const verify = async () => {
    if (
      !userId ||
      !activeShopId ||
      !id ||
      !canVerify ||
      verifyMutation.isPending ||
      !receipt ||
      receipt.items.length === 0
    ) {
      return;
    }

    setVerifyError(null);
    const items: VerifyReceiptBody["items"] = [];
    for (const item of receipt.items) {
      if (!item.ocrQuantityText) {
        items.push({ id: item.id, accepted: true });
        continue;
      }
      const correction = correctedQuantities[item.id] ?? item.ocrQuantityText;
      const quantity = Number(correction);
      if (!/^(?:\d+(?:\.\d{1,3})?|\.\d{1,3})$/.test(correction.trim()) || quantity <= 0 || quantity > 999999999.999) {
        setVerifyError(`Enter a valid quantity for ${item.rawName}.`);
        return;
      }
      items.push({ id: item.id, accepted: true, quantity });
    }
    try {
      await verifyMutation.mutateAsync({ id, body: { items } });
    } catch (cause) {
      setVerifyError(
        cause instanceof Error
          ? cause.message
          : "Could not verify the receipt.",
      );
    }
  };

  const failureMessage =
    receipt?.status === "failed" ? (receipt.errorMessage ?? null) : null;

  const receiptCurrency = receipt?.currency ?? currency;

  const handleRetry = () => {
    void receiptQuery.refetch();
  };
  const verifyPending = verifyMutation.isPending;
  return {
    userId,
    activeShopId,
    receipt,
    verifyError,
    loading,
    error,
    close,
    canEditDraft,
    canVerify,
    correctedQuantities,
    correctQuantity: (itemId: string, value: string) => {
      setCorrectedQuantities((previous) => ({ ...previous, [itemId]: value }));
      setVerifyError(null);
    },
    verify,
    failureMessage,
    receiptCurrency,
    handleRetry,
    verifyPending,
  };
}
export type ReceiptDetailPageModel = ReturnType<typeof useReceiptDetailPage>;
