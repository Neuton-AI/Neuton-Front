import type React from "react";
import { Input } from "@/components/ui";
import { isInventoryEnabled } from "@/lib/featureFlags";
import { formatMoney, formatQuantity } from "@/lib/format";
import type { ReceiptDetailPageModel } from "../../ReceiptDetailPage.module";
import { ReceiptDetailStatus } from "../ReceiptDetailStatus/ReceiptDetailStatus";

type Receipt = NonNullable<ReceiptDetailPageModel["receipt"]>;
type Correction = Pick<ReceiptDetailPageModel, "correctQuantity" | "correctedQuantities" | "verifyPending">;

interface IReceiptLines {
  receipt: Receipt;
  currency: string;
  correction?: Correction;
}

export const ReceiptLines: React.FC<IReceiptLines> = ({
  receipt,
  currency,
  correction,
}) => {
  const unverifiedDescription = isInventoryEnabled()
    ? "Extracted, not reviewed. These numbers have not been added to inventory yet."
    : "Extracted, not reviewed. These numbers have not been confirmed yet.";
  return (
    <section
      aria-labelledby="receipt-line-items"
      className="flex flex-1 shrink-0 flex-col gap-1.5"
    >
      <div className="flex items-center justify-between gap-3 pb-0.5">
        <h2
          id="receipt-line-items"
          className="text-18 font-medium leading-25 text-ink"
        >
          Line items
        </h2>
        <ReceiptDetailStatus status={receipt.status} />
      </div>
      {receipt.status === "unverified" ? (
        <p id="receipt-review-description" className="sr-only">
          {unverifiedDescription}
        </p>
      ) : null}
      {receipt.items.length === 0 ? (
        <p className="text-body text-ink-muted">
          {receipt.status === "pending" || receipt.status === "processing"
            ? "Waiting for extraction to finish."
            : "No line items were extracted."}
        </p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {receipt.items.map((item) => (
            <ReceiptLine
              key={item.id}
              item={item}
              currency={currency}
              correction={correction}
            />
          ))}
        </ul>
      )}
    </section>
  );
};

interface IReceiptLine {
  item: Receipt["items"][number];
  currency: string;
  correction?: Correction;
}

const ReceiptLine: React.FC<IReceiptLine> = ({ item, currency, correction }) => {
  const rawQuantity = item.ocrQuantityText;
  const quantity = rawQuantity ?? formatQuantity(item.quantity);
  return (
    <li className="flex items-center justify-between gap-3 border-b border-hairline-soft py-2">
      <div className="flex min-w-0 flex-col">
        <span className="break-words text-14 leading-155 text-ink">
          {item.rawName}
        </span>
        <div className="text-label font-medium text-ink-muted">
          {rawQuantity && correction ? (
            <Input
              aria-label={`Quantity for ${item.rawName}`}
              inputMode="decimal"
              value={correction.correctedQuantities[item.id] ?? rawQuantity}
              onChange={(event) => correction.correctQuantity(item.id, event.target.value)}
              disabled={correction.verifyPending}
              className="w-20"
            />
          ) : quantity} ×{" "}
          {item.unitPrice === null || item.unitPrice === undefined
            ? "—"
            : formatMoney(item.unitPrice, currency)}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span className="text-16 font-medium leading-140 text-ink">
          {item.totalPrice === null || item.totalPrice === undefined
            ? "—"
            : formatMoney(item.totalPrice, currency)}
        </span>
      </div>
    </li>
  );
};
