import type React from "react";
import type { MediaKind } from "@/features/uploads/types";

const LABELS: Record<MediaKind, string> = {
  receipt: "Receipt",
  recipe: "Recipe",
  product: "Recipe",
  order: "Order",
};

interface ICaptureKinds {
  kind: MediaKind;
  availableKinds: readonly MediaKind[];
  disabled: boolean;
  onSelect: (kind: MediaKind) => void;
}

export const CaptureKinds: React.FC<ICaptureKinds> = ({
  kind,
  availableKinds,
  disabled,
  onSelect,
}) => {
  return (
    <div className="capture-kinds" aria-label="Document type">
      {availableKinds.map((key) => (
        <button
          key={key}
          type="button"
          aria-pressed={kind === key}
          disabled={disabled}
          onClick={() => onSelect(key)}
        >
          {LABELS[key]}
        </button>
      ))}
    </div>
  );
};
