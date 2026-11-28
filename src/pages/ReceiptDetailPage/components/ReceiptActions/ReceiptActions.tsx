import type React from "react";
import { InlineNotice } from "@/components/feedback";
import type { ReceiptDetailPageModel } from "../../ReceiptDetailPage.module";
import { ReceiptStatusIcon } from "../ReceiptDetailStatus/ReceiptDetailStatus";

interface IReceiptActions {
  model: ReceiptDetailPageModel;
}

export const ReceiptActions: React.FC<IReceiptActions> = ({ model }) => {
  const receipt = model.receipt;
  if (!receipt || !model.canVerify) return null;
  return (
    <div className="flex shrink-0 flex-col gap-3 px-5">
      {model.verifyError ? (
        <InlineNotice tone="error">{model.verifyError}</InlineNotice>
      ) : null}
      <button
        type="button"
        disabled={model.verifyPending || receipt.items.length === 0}
        aria-busy={model.verifyPending}
        aria-describedby="receipt-review-description"
        onClick={() => void model.verify()}
        className="pressable inline-flex h-12 items-center justify-center gap-2 rounded-card bg-brand-teal text-body font-semibold text-ink disabled:cursor-not-allowed disabled:opacity-45"
      >
        <ReceiptStatusIcon verified className="h-[18px] w-[18px] shrink-0" />
        {model.verifyPending ? "Verifying…" : "Verify Receipt"}
      </button>
    </div>
  );
};
