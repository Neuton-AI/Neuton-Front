import type React from "react";
import { IconBox } from "@/components/icons";
import { formatQuantity } from "@/lib/format";
import type { CatalogPageModel } from "../../CatalogPage.module";

type Item = CatalogPageModel["inventory"][number];

interface IInventoryTile {
  item: Item;
}

export const InventoryTile: React.FC<IInventoryTile> = ({ item }) => {
  return (
    <div className="flex aspect-square flex-col gap-2 rounded-card bg-surface-card p-3">
      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-input bg-surface-canvas">
        <IconBox className="h-4.75 w-4.75 text-ink-muted-soft" />
      </div>
      <div className="h-4.5 shrink-0" aria-hidden="true" />
      <p className="truncate text-label font-medium text-ink-muted">
        {item.name}
      </p>
      <p className="truncate text-22 font-medium leading-1.3 text-ink">
        {formatQuantity(item.baseUnitAmount, item.baseUnit)}
      </p>
    </div>
  );
};

interface ICatalogInventory {
  model: CatalogPageModel;
}

export const CatalogInventory: React.FC<ICatalogInventory> = ({ model }) => {
  if (model.errors.inventory) return null;
  return (
    <>
      {model.inventory.map((item) => (
        <InventoryTile key={item.id} item={item} />
      ))}
    </>
  );
};
