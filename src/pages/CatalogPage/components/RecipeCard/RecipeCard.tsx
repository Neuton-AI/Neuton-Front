import type React from "react";
import { formatMoney } from "@/lib/format";
import { Link } from "react-router-dom";
import type { CatalogPageModel } from "../../CatalogPage.module";
import { RecipeStatusPill } from "../RecipeStatusPill/RecipeStatusPill";
import { CatalogThumbnail } from "../CatalogThumbnail/CatalogThumbnail";
import { useRecipeCardThumbnail } from "./RecipeCard.module";
import "../CatalogCard.css";

interface IRecipeCard {
  recipe: CatalogPageModel["recipes"][number];
  currency: string;
  state: CatalogPageModel["recipeNavigationState"];
}

export const RecipeCard: React.FC<IRecipeCard> = ({
  recipe,
  currency,
  state,
}) => {
  const { thumbnailUrl, onImageError } = useRecipeCardThumbnail(recipe);
  const { incomplete } = recipe;
  const status = recipe.localUpload ? "uploading" : recipe.status;
  let recipeCost = recipe.costing.batchCost;
  const partialUnitCost = recipe.orderPricing?.unitCost;
  if (incomplete && recipeCost == null && partialUnitCost?.trim()) {
    recipeCost = recipe.costing.ingredientsCost + recipe.costing.laborCost;
  }

  let costLabel = incomplete ? "incomplete" : "No price yet";
  if (recipeCost != null && Number.isFinite(recipeCost)) {
    const suffix = incomplete ? " (Partial)" : "";
    costLabel = `${formatMoney(recipeCost, currency)}${suffix}`;
  }
  return (
    <article className="catalog-card">
      <Link
        to={`/catalog/recipes/${recipe.id}`}
        state={state}
        className="catalog-card__link"
      >
        <CatalogThumbnail
          imageUrl={thumbnailUrl}
          onImageError={onImageError}
        />
        <div className="catalog-card__body">
          <h2 dir="auto" className="catalog-card__title" title={recipe.name}>
            {recipe.name}
          </h2>
          <p className="catalog-card__metadata flex items-center gap-1">
            <svg
              aria-hidden="true"
              width="14"
              height="14"
              viewBox="0 0 14 14"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="7" cy="7" r="5.833" />
              <path d="M7 3.5V7l2.333 1.167" />
            </svg>
            {recipe.prepTimeMinutes} min
          </p>
          <p className="catalog-card__metadata flex flex-wrap items-center gap-x-1.5">
            Recipe cost{" "}
            <span className="catalog-card__amount">
              {costLabel}
            </span>
          </p>
        </div>
      </Link>
      <RecipeStatusPill status={status} />
    </article>
  );
};
