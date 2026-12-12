import { useAuth, useShopMemberships } from "@/features/auth/auth";
import {
  useBarcodePrice,
  useManualProduct,
  useArchiveRecipe,
  useRecipe,
  useUpdateRecipe,
} from "@/features/recipes/recipesApi";
import { useRecipeNavigation } from "@/features/recipes/recipeNavigation";
import type {
  Recipe,
  RecipeUpdate,
  ManualProductInput,
} from "@/features/recipes/types";
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type UIEvent,
} from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { mergeDraft } from "@/features/sync/merge";

type IngredientDraft = {
  key: string;
  extractedName: string;
  rawMaterialName: string;
  quantity: string;
  rawSrcUnit: string;
  inventoryItemId: string | null;
  generalPriceId: string | null;
  linked: boolean;
};
type Draft = {
  name: string;
  imageUrl: string;
  prepTimeMinutes: string;
  yieldQuantity: string;
  yieldUnit: string;
  allergens: string[];
  steps: string[];
  ingredients: IngredientDraft[];
};

function ingredientUpdate(
  { key: _key, linked: _linked, quantity, ...ingredient }: IngredientDraft,
): RecipeUpdate["ingredients"][number] {
  return { ...ingredient, quantity: Number(quantity) };
}

function recipeDraft(recipe: Recipe): Draft {
  return {
    name: recipe.name,
    imageUrl: recipe.imageUrl ?? "",
    prepTimeMinutes: String(recipe.prepTimeMinutes),
    yieldQuantity: String(recipe.yieldQuantity),
    yieldUnit: recipe.yieldUnit,
    allergens: [...(recipe.allergens ?? [])],
    steps: recipe.steps.map((step) => step.instruction),
    ingredients: recipe.costing.ingredients.map((ingredient, index) => ({
      key: ingredient.id ?? `original-${index}`,
      extractedName: ingredient.extractedName,
      rawMaterialName: ingredient.rawMaterialName,
      quantity: String(ingredient.quantity),
      rawSrcUnit: ingredient.rawSrcUnit,
      inventoryItemId: ingredient.inventoryItemId ?? null,
      generalPriceId: ingredient.generalPriceId ?? null,
      linked: ingredient.linked,
    })),
  };
}

export function useRecipeEditPage() {
  const { id = "" } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { user, userId, loading: authLoading } = useAuth();
  const {
    memberships,
    hasPermission,
    activeShopId,
    loading: membershipsLoading,
  } = useShopMemberships(user?.id);
  const canManage = hasPermission("recipes.edit");
  const query = useRecipe(userId, activeShopId, id);
  const recipe = query.data?.recipe;
  const canArchive = hasPermission("recipes.archive") && recipe?.isActive === true;
  const update = useUpdateRecipe(userId, activeShopId);
  const archiveMutation = useArchiveRecipe(userId, activeShopId);
  const barcode = useBarcodePrice(userId, activeShopId);
  const manual = useManualProduct(userId, activeShopId);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [page, setPage] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [editorScanKey, setEditorScanKey] = useState<string | null>(null);
  const [editingPhoto, setEditingPhoto] = useState(false);
  const [allergenResetKey, setAllergenResetKey] = useState(0);
  const initialized = useRef("");
  const baseDraft = useRef<Draft | null>(null);
  const [conflicts, setConflicts] = useState<string[]>([]);
  const nextKey = useRef(0);
  const scanRequest = useRef(0);
  const carouselRef = useRef<HTMLDivElement>(null);
  const focusIngredient = params.get("ingredient");
  const linkIngredient = params.get("linkIngredient");
  const scanKey = linkIngredient ?? editorScanKey;
  const focusedContext = useRef("");
  const busy = update.isPending || archiveMutation.isPending;
  const editorReady =
    Boolean(draft && recipe && canManage) &&
    !authLoading &&
    !membershipsLoading &&
    !query.isLoading;
  const { showDetails } = useRecipeNavigation();

  useEffect(() => {
    carouselRef.current
      ?.querySelectorAll<HTMLElement>('[role="tabpanel"]')
      .forEach((panel, index) => {
        // Keep offscreen form controls out of keyboard navigation as well as the accessibility tree.
        if (index !== page && panel.contains(document.activeElement)) {
          document
            .getElementById(`recipe-tab-${page}`)
            ?.focus({ preventScroll: true });
        }
        panel.inert = index !== page;
      });
  }, [page, editorReady]);

  useEffect(() => {
    const context = `${activeShopId}:${id}`;
    if (!recipe) return;
    const incoming = recipeDraft(recipe);
    if (initialized.current === context) {
      const base = baseDraft.current;
      if (base)
        setDraft((current) => {
          if (!current) return incoming;
          const merged = mergeDraft(base, current, incoming);
          if (merged.conflicts.length)
            setConflicts((previous) => [
              ...new Set([...previous, ...merged.conflicts]),
            ]);
          return merged.data;
        });
      baseDraft.current = incoming;
      return;
    }
    initialized.current = context;
    baseDraft.current = incoming;
    setDraft(incoming);
    setConflicts([]);
    setPage(0);
    setError(null);
    setEditorScanKey(null);
    scanRequest.current += 1;
  }, [recipe, activeShopId, id]);

  useEffect(() => {
    const context = `${activeShopId}:${id}:${focusIngredient}`;
    if (!draft || !focusIngredient || focusedContext.current === context)
      return;
    const selected =
      draft.ingredients.find((row) => row.key === focusIngredient) ??
      draft.ingredients[Number(focusIngredient)];
    if (selected)
      document.getElementById(`ingredient-${selected.key}`)?.focus();
    focusedContext.current = context;
  }, [draft, focusIngredient, activeShopId, id]);

  useEffect(
    () => () => {
      scanRequest.current += 1;
    },
    [],
  );

  function changeField<K extends keyof Draft>(field: K, value: Draft[K]) {
    setDraft((current) => (current ? { ...current, [field]: value } : current));
  }

  function changeIngredient(
    key: string,
    field: "extractedName" | "quantity" | "rawSrcUnit",
    value: string,
  ) {
    setDraft((current) =>
      current
        ? {
            ...current,
            ingredients: current.ingredients.map((row) => {
              if (row.key !== key) return row;
              return field === "extractedName"
                ? {
                    ...row,
                    extractedName: value,
                    rawMaterialName: value,
                    inventoryItemId: null,
                    generalPriceId: null,
                    linked: false,
                  }
                : { ...row, [field]: value };
            }),
          }
        : current,
    );
  }

  function addIngredient() {
    setDraft((current) =>
      current
        ? {
            ...current,
            ingredients: [
              ...current.ingredients,
              {
                key: `new-${nextKey.current++}`,
                extractedName: "",
                rawMaterialName: "",
                quantity: "1",
                rawSrcUnit: "g",
                inventoryItemId: null,
                generalPriceId: null,
                linked: false,
              },
            ],
          }
        : current,
    );
  }

  function removeIngredient(key: string) {
    setDraft((current) =>
      current
        ? {
            ...current,
            ingredients: current.ingredients.filter((row) => row.key !== key),
          }
        : current,
    );
  }

  function changeStep(index: number, value: string) {
    if (draft)
      changeField(
        "steps",
        draft.steps.map((step, i) => (i === index ? value : step)),
      );
  }

  function toggleAllergen(allergen: string) {
    if (!draft) return;
    changeField(
      "allergens",
      draft.allergens.includes(allergen)
        ? draft.allergens.filter((item) => item !== allergen)
        : [...draft.allergens, allergen],
    );
  }

  function closeScanner() {
    scanRequest.current += 1;
    setEditorScanKey(null);
    setScanError(null);
  }

  function dismissScanner() {
    if (linkIngredient !== null) {
      if (!barcode.isPending && !manual.isPending && !update.isPending) {
        showDetails();
      }
      return;
    }
    closeScanner();
  }

  function openScanner(key: string) {
    if (!canManage || busy) return;
    const row = draft?.ingredients.find((ingredient) => ingredient.key === key);
    if (!row || !row.rawMaterialName.trim()) {
      setError("Enter the ingredient name before linking a product.");
      return;
    }
    scanRequest.current += 1;
    setScanError(null);
    setEditorScanKey(key);
  }

  async function applyIngredientLink(linkedIngredient: IngredientDraft, request: number) {
    if (linkIngredient !== null) {
      const ingredients = baseDraft.current?.ingredients;
      const target = ingredients?.find((ingredient) => ingredient.key === linkedIngredient.key);
      if (!ingredients || !target || target.linked) {
        throw new Error("This ingredient changed. Reopen it from the recipe to link a product.");
      }
      await update.mutateAsync({
        id,
        body: {
          ingredients: ingredients.map((ingredient) =>
            ingredientUpdate(ingredient.key === linkedIngredient.key ? linkedIngredient : ingredient),
          ),
        },
      });
      if (request === scanRequest.current) showDetails();
      return;
    }

    setDraft((current) =>
      current && {
        ...current,
        ingredients: current.ingredients.map((ingredient) =>
          ingredient.key === linkedIngredient.key ? linkedIngredient : ingredient,
        ),
      },
    );
    closeScanner();
  }

  async function linkBarcode(value: string) {
    const row = draft?.ingredients.find(
      (ingredient) => ingredient.key === scanKey,
    );
    if (!row || !canManage || busy || barcode.isPending || !userId || !activeShopId)
      return;
    const request = ++scanRequest.current;
    setScanError(null);
    try {
      const { price } = await barcode.mutateAsync({
        id,
        body: {
          barcode: value,
          rawMaterialName: row.rawMaterialName,
          quantity: Number(row.quantity),
          rawSrcUnit: row.rawSrcUnit,
        },
      });
      if (request !== scanRequest.current) return;
      await applyIngredientLink(
        {
          ...row,
          extractedName: price.rawName,
          rawMaterialName: price.rawMaterialName,
          inventoryItemId: null,
          generalPriceId: price.id,
          linked: true,
        },
        request,
      );
    } catch (cause) {
      if (request === scanRequest.current) {
        setScanError(
          cause instanceof Error
            ? cause.message
            : "Could not find a price for that barcode.",
        );
      }
    }
  }

  async function linkManualProduct(
    value: Omit<ManualProductInput, "rawMaterialName">,
  ) {
    const row = draft?.ingredients.find(
      (ingredient) => ingredient.key === scanKey,
    );
    if (!row || !canManage || busy || manual.isPending || !userId || !activeShopId)
      return;
    const request = ++scanRequest.current;
    setScanError(null);
    try {
      const body = { ...value, rawMaterialName: row.rawMaterialName };
      const previous = manual.variables;
      // Retry the recipe save without creating the same manual product twice.
      const canReuseProduct =
        linkIngredient !== null &&
        previous?.id === id &&
        JSON.stringify(previous.body) === JSON.stringify(body);
      const savedProduct = canReuseProduct ? manual.data : undefined;
      const { product, usage } = savedProduct ?? (await manual.mutateAsync({ id, body }));
      if (request !== scanRequest.current) return;
      await applyIngredientLink(
        {
          ...row,
          extractedName: product.name,
          rawMaterialName: product.rawMaterialName,
          quantity: String(usage.baseUnitAmount),
          rawSrcUnit: usage.baseUnit,
          inventoryItemId: null,
          generalPriceId: product.id,
          linked: true,
        },
        request,
      );
    } catch (cause) {
      if (request === scanRequest.current) {
        setScanError(
          cause instanceof Error ? cause.message : "Could not save product.",
        );
      }
    }
  }

  async function save() {
    if (!draft || !canManage || !userId || !activeShopId || busy) return;
    if (conflicts.length) {
      setError("Resolve the competing changes before saving.");
      return;
    }
    setError(null);
    if (
      !draft.name.trim() ||
      draft.ingredients.length === 0 ||
      draft.ingredients.some(
        (row) =>
          !row.extractedName.trim() ||
          !row.rawMaterialName.trim() ||
          !row.rawSrcUnit.trim() ||
          !Number.isFinite(Number(row.quantity)) ||
          Number(row.quantity) <= 0,
      ) ||
      !Number.isFinite(Number(draft.yieldQuantity)) ||
      Number(draft.yieldQuantity) <= 0 ||
      !Number.isInteger(Number(draft.prepTimeMinutes)) ||
      Number(draft.prepTimeMinutes) < 0
    ) {
      setError(
        "Enter a recipe name, valid preparation time and servings, and at least one ingredient with a positive amount and unit.",
      );
      selectPage(0);
      return;
    }
    const body: RecipeUpdate = {
      name: draft.name.trim(),
      imageUrl: draft.imageUrl.trim() || null,
      prepTimeMinutes: Number(draft.prepTimeMinutes),
      yieldQuantity: Number(draft.yieldQuantity),
      yieldUnit: draft.yieldUnit,
      allergens: draft.allergens,
      steps: draft.steps
        .filter((step) => step.trim())
        .map((instruction, index) => ({
          stepNumber: index + 1,
          instruction: instruction.trim(),
        })),
      ingredients: draft.ingredients.map(ingredientUpdate),
    };
    try {
      await update.mutateAsync({ id, body });
      showDetails();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not save the recipe.",
      );
    }
  }

  async function archive() {
    if (!canArchive || !canManage || busy || !userId || !activeShopId) return;
    if (
      !window.confirm(
        "Archive this recipe? It will be removed from the catalog and new orders. Its ingredients, scans, and order history will be kept.",
      )
    ) {
      return;
    }
    setError(null);
    try {
      await archiveMutation.mutateAsync({ id });
      navigate("/catalog?tab=recipes", { replace: true });
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not archive the recipe.",
      );
    }
  }

  function reset() {
    if (!recipe || busy) return;
    closeScanner();
    setDraft(recipeDraft(recipe));
    baseDraft.current = recipeDraft(recipe);
    setConflicts([]);
    setAllergenResetKey((current) => current + 1);
    setError(null);
    setEditingPhoto(false);
  }

  function selectPage(index: number, animate = true) {
    const carousel = carouselRef.current;
    if (!carousel?.clientWidth || !animate) setPage(index);
    // CSS supplies smooth scrolling and the reduced-motion override; keyboard changes stay instant.
    carousel?.scrollTo({
      left: index * carousel.clientWidth,
      behavior: animate ? "auto" : "instant",
    });
  }

  function onCarouselScroll(event: UIEvent<HTMLDivElement>) {
    const carousel = event.currentTarget;
    if (carousel.clientWidth > 0) {
      setPage(
        Math.max(
          0,
          Math.min(1, Math.round(carousel.scrollLeft / carousel.clientWidth)),
        ),
      );
    }
  }

  function onTabKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    let next: number;
    if (event.key === "ArrowRight") next = Math.min(index + 1, 1);
    else if (event.key === "ArrowLeft") next = Math.max(index - 1, 0);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = 1;
    else return;
    event.preventDefault();
    selectPage(next, false);
    document
      .getElementById(`recipe-tab-${next}`)
      ?.focus({ preventScroll: true });
  }

  return {
    conflicts,
    resolveConflict: (field: string, choice: "local" | "server") => {
      if (choice === "server" && baseDraft.current) {
        const incoming = baseDraft.current;
        setDraft((current) =>
          current
            ? { ...current, [field]: incoming[field as keyof Draft] }
            : current,
        );
      }
      setConflicts((current) => current.filter((key) => key !== field));
    },
    draft,
    recipe,
    page,
    selectPage,
    error: error ?? (query.error instanceof Error ? query.error.message : null),
    loading: authLoading || membershipsLoading || query.isLoading,
    canManage,
    canArchive,
    busy,
    saving: update.isPending,
    changeField,
    changeIngredient,
    addIngredient,
    removeIngredient,
    changeStep,
    toggleAllergen,
    allergenResetKey,
    save,
    archive,
    reset,
    close: showDetails,
    retry: () => void query.refetch(),
    carouselRef,
    onCarouselScroll,
    onTabKeyDown,
    isLinked: (ingredient: IngredientDraft) => ingredient.linked,
    linkingFromDetails: linkIngredient !== null,
    scanError,
    clearScanError: () => setScanError(null),
    scanBusy: barcode.isPending || manual.isPending || update.isPending,
    scanIngredient: draft?.ingredients.find(
      (ingredient) => ingredient.key === scanKey,
    ),
    scanCurrency:
      memberships.find((row) => row.shopId === activeShopId)?.shops?.currency ??
      "USD",
    linkManualProduct,
    openScanner,
    closeScanner: dismissScanner,
    linkBarcode,
    editingPhoto,
    setEditingPhoto,
  };
}

export type RecipeEditPageModel = ReturnType<typeof useRecipeEditPage>;
