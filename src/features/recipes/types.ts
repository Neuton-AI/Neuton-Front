import type { DocumentSource } from '@/features/uploads/types';

export type RecipeStatus = 'pending' | 'processing' | 'unverified' | 'verified' | 'failed';

export type RecipeOrderPricing = {
  unitPrice: string;
  unitCost: string;
  costComplete: boolean;
};

export type RecipeOrderPricingError = {
  code: 'INVALID_RECIPE_YIELD' | 'ORDER_PRICING_UNAVAILABLE';
  message: string;
};

export type RecipeOrderPricingResult = {
  orderPricing: RecipeOrderPricing | null;
  orderPricingError: RecipeOrderPricingError | null;
};

export type RecipeIngredient = {
  id?: string;
  retrievedName: string;
  quantity: number;
  rawSrcUnit: string;
  rawMaterialName: string;
  baseUnit?: string | null;
  baseUnitAmount?: string | null;
  averageUnitCost: number | null;
  lineCost: number | null;
  currentQuantity: number;
  inventoryItemId: string | null;
  generalPriceId: string | null;
  extractedName: string;
  linked: boolean;
};

export type RecipePhoto = {
  id: string;
  contentType: string;
  width: number;
  height: number;
  byteSize: number;
  position: number;
  createdAt: string;
  /** Present only on locally-saved pending photos before server confirmation. */
  localOnly?: boolean;
  originalFilename?: string | null;
};

export type RecipeGalleryPatch = {
  addPhotoIds: string[];
  removePhotoIds: string[];
  previewPhotoId?: string | null;
};

export type PendingRecipePhotoFile = {
  id: string;
  file: Blob;
  previewBlob: Blob | null;
  filename: string;
  contentType: string;
  byteSize: number;
  width: number;
  height: number;
};

export type RecipeGalleryDraftSave = {
  addPhotos: PendingRecipePhotoFile[];
  removePhotoIds: string[];
  previewPhotoId?: string | null;
};

export type RecipeUpdate = {
  name: string;
  imageUrl: string | null;
  prepTimeMinutes: number;
  yieldQuantity: number;
  yieldUnit: string;
  allergens: string[];
  steps: { stepNumber: number; instruction: string }[];
  ingredients: {
    extractedName: string;
    rawMaterialName: string;
    quantity: number;
    rawSrcUnit: string;
    inventoryItemId: string | null;
    generalPriceId: string | null;
  }[];
  gallery?: RecipeGalleryPatch;
};

export type BarcodePriceInput = {
  barcode: string;
  rawMaterialName: string;
  quantity: number;
  rawSrcUnit: string;
};

export type ManualProductInput = Omit<BarcodePriceInput, 'barcode'> & {
  name: string;
  price: number;
  packageSize: number;
  packageUnit: 'g' | 'kg' | 'ml' | 'l' | 'pcs';
};

export type ManualProduct = {
  id: string;
  name: string;
  rawMaterialName: string;
};

export type ManualProductUsage = {
  baseUnit: string;
  baseUnitAmount: number;
};

export type BarcodePrice = {
  id: string;
  rawName: string;
  rawMaterialName: string;
  rawSrcUnit: string;
  quantity: number;
  baseUnit: string;
  baseUnitAmount: number | string;
  baseUnitCost: number | string;
};

export type RecipeCosting = {
  costComplete: boolean;
  unresolvedCount: number;
  ingredientsCost: number;
  laborCost: number;
  batchCost: number | null;
  unitCost: number | null;
  yieldQuantity: number;
  retailPrice: number | null;
  appliedMarginPercent: number | '0.00';
  /** False when any ingredient is short for a single batch. */
  inStock: boolean;
  ingredients: RecipeIngredient[];
  linkedCount: number;
  totalCount: number;
};

export type Recipe = RecipeOrderPricingResult & {
  /** Version of the server snapshot read from the local document store. */
  localServerVersion?: number;
  /** Presentation metadata from the local document envelope, never sent to the API. */
  localUpload?: boolean;
  sources?: DocumentSource[];
  id: string;
  shopId: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  previewPhotoId?: string | null;
  photos?: RecipePhoto[];
  categoryId: string | null;
  prepTimeMinutes: number;
  yieldQuantity: string;
  yieldUnit: string;
  targetMarginPct: string | null;
  allergens: string[] | null;
  steps: { stepNumber: number; instruction: string }[];
  isActive: boolean;
  status?: RecipeStatus;
  createdAt: string;
  updatedAt: string;
  costing: RecipeCosting;
};
