import type { FormField } from "@/components/FormFields/schema";
import { validateFields } from "@/components/FormFields/schema";
import {
  useAuth,
  useCurrentShop,
  useShopMemberships,
} from "@/features/auth/auth";
import {
  useDeleteShop,
  useShopSettings,
  useUpdateShop,
} from "@/features/shops/shopsApi";
import { toNumber } from "@/lib/format";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

export type ShopSettingsFormValues = {
  storeAddress: string;
  targetProfitMargin: string;
  hourlyLaborCost: string;
  deliveryBaseFee: string;
};

export type ShopSettingsNotice = {
  tone: "success" | "error";
  message: string;
};

const SHOP_SETTINGS_FIELDS: readonly FormField<ShopSettingsFormValues>[] = [
  {
    kind: "input",
    name: "storeAddress",
    id: "shop-address",
    label: "Store address",
    dense: true,
    placeholder: "18 Market Street, Riverside",
    maxLength: 300,
  },
  {
    kind: "input",
    name: "targetProfitMargin",
    id: "shop-margin",
    label: "Target profit margin",
    dense: true,
    type: "number",
    inputMode: "decimal",
    min: 0,
    max: 999,
    step: 0.5,
  },
  {
    kind: "input",
    name: "hourlyLaborCost",
    id: "shop-labor",
    label: "Hourly labor cost",
    dense: true,
    type: "number",
    inputMode: "decimal",
    min: 0,
    step: 0.25,
  },
  {
    kind: "input",
    name: "deliveryBaseFee",
    id: "shop-base-fee",
    label: "Default delivery fee",
    dense: true,
    type: "number",
    inputMode: "decimal",
    required: true,
    min: 0,
    max: 100_000,
    step: 0.01,
  },
];

export function getCurrencySymbol(currency: string): string {
  try {
    const parts = new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      currencyDisplay: "narrowSymbol",
    }).formatToParts(0);
    const symbol = parts.find((part) => part.type === "currency")?.value;
    if (symbol) return symbol;
  } catch {
    // Unknown currency codes fall back to the raw code.
  }
  return currency;
}

export function useShopSettingsPage() {
  const { user, userId } = useAuth();
  const { memberships, activeShopId, hasPermission } = useShopMemberships(
    user?.id,
  );
  const activeShop = useCurrentShop(memberships, activeShopId);
  const navigate = useNavigate();

  const role = memberships.find(
    (membership) => membership.shopId === activeShopId,
  )?.role;
  const canEditSettings = hasPermission("settings.edit");
  const canDelete = role === "owner" && Boolean(activeShopId);

  const shopQuery = useShopSettings(userId, activeShopId);
  const updateShop = useUpdateShop(userId, activeShopId);
  const deleteShop = useDeleteShop(userId, activeShopId);

  const headingRef = useRef<HTMLHeadingElement>(null);
  const seededShopIdRef = useRef<string | null>(null);

  const [notice, setNotice] = useState<ShopSettingsNotice | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [typedName, setTypedName] = useState("");
  const [deleteMessage, setDeleteMessage] = useState<string | null>(null);

  const [formValues, setFormValues] = useState<ShopSettingsFormValues>({
    storeAddress: "",
    targetProfitMargin: "",
    hourlyLaborCost: "",
    deliveryBaseFee: "",
  });

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  const shop = shopQuery.data?.shop ?? null;

  // Seed once per shop id so a refetch or save response does not clobber
  // text the user is still typing.
  useEffect(() => {
    if (!shop || seededShopIdRef.current === shop.id) return;
    seededShopIdRef.current = shop.id;
    setFormValues({
      storeAddress: shop.storeAddress ?? "",
      targetProfitMargin: toNumber(shop.targetProfitMargin).toString(),
      hourlyLaborCost: toNumber(shop.hourlyLaborCost).toFixed(2),
      deliveryBaseFee: toNumber(shop.deliveryBaseFee).toFixed(2),
    });
  }, [shop]);

  const resolvedShopName = shop?.name ?? activeShop?.name;
  const shopName = resolvedShopName ?? "";

  const resolvedCurrency = shop?.currency ?? activeShop?.currency;
  const currency = resolvedCurrency ?? "USD";
  const currencySymbol = getCurrencySymbol(currency);

  const resolvedTimezone = shop?.timezone ?? activeShop?.timezone;
  const timezone = resolvedTimezone ?? "";

  const subtitleParts = [shopName, currency, timezone].filter(Boolean);
  const subtitle =
    subtitleParts.length > 0 ? subtitleParts.join(" · ") : undefined;

  let errorMessage: string | null = null;
  if (shopQuery.error instanceof Error) {
    errorMessage = shopQuery.error.message;
  } else if (shopQuery.error) {
    errorMessage = "Could not load shop settings.";
  }

  const handleFieldChange = (
    name: keyof ShopSettingsFormValues,
    value: string,
  ) => {
    setFormValues((prev) => ({ ...prev, [name]: value }));
  };

  const handleRetry = () => {
    void shopQuery.refetch();
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!userId || !activeShopId || !canEditSettings || updateShop.isPending) {
      return;
    }

    setNotice(null);
    const validationError = Object.values(
      validateFields(SHOP_SETTINGS_FIELDS, formValues),
    )[0];
    if (validationError) {
      setNotice({ tone: "error", message: String(validationError) });
      return;
    }

    try {
      await updateShop.mutateAsync({
        storeAddress: formValues.storeAddress.trim() || null,
        targetProfitMargin: Number(formValues.targetProfitMargin),
        hourlyLaborCost: Number(formValues.hourlyLaborCost),
        deliveryBaseFee: Number(formValues.deliveryBaseFee),
      });
      setNotice({ tone: "success", message: "Shop settings saved." });
    } catch (cause) {
      setNotice({
        tone: "error",
        message:
          cause instanceof Error
            ? cause.message
            : "Could not save shop settings.",
      });
    }
  };

  const confirmDeleteDisabled =
    typedName !== shopName || deleteShop.isPending || !shopName;

  const openDelete = () => {
    setTypedName("");
    setDeleteMessage(null);
    setDeleteOpen(true);
  };

  const closeDelete = () => {
    if (deleteShop.isPending) return;
    setDeleteOpen(false);
    setTypedName("");
    setDeleteMessage(null);
  };

  const confirmDelete = async () => {
    if (confirmDeleteDisabled) return;
    try {
      await deleteShop.mutateAsync(typedName);
      setDeleteOpen(false);
      setTypedName("");
      setDeleteMessage(null);
      navigate("/settings", { replace: true });
    } catch (cause) {
      setDeleteMessage(
        cause instanceof Error ? cause.message : "Could not delete this shop.",
      );
    }
  };

  return {
    activeShopId,
    headingRef,
    subtitle,
    shop,
    shopName,
    currency,
    currencySymbol,
    canEditSettings,
    canDelete,
    formValues,
    handleFieldChange,
    notice,
    save,
    updateShopPending: updateShop.isPending,
    shopQueryError: shopQuery.error,
    errorMessage,
    handleRetry,
    shopQueryIsLoading: shopQuery.isLoading,
    deleteOpen,
    typedName,
    setTypedName,
    deleteMessage,
    confirmDeleteDisabled,
    deletePending: deleteShop.isPending,
    openDelete,
    closeDelete,
    confirmDelete,
  };
}

export type ShopSettingsPageModel = ReturnType<typeof useShopSettingsPage>;
