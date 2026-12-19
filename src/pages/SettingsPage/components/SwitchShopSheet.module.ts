import type { ShopMembership } from "@/features/shops/types";
import { MOTION_EXIT_MS } from "@/lib/motion";
import { usePresence } from "@/lib/usePresence";
import { useCallback, useEffect, useId, useRef, useState } from "react";

export function formatRoleLabel(role: ShopMembership["role"]): string {
  if (!role) return "";
  return `${role[0].toUpperCase()}${role.slice(1)}`;
}

export function buildShopSubtitle(
  membership: ShopMembership,
  isActive: boolean,
  activePlanLabel?: string | null,
): string {
  const parts = [formatRoleLabel(membership.role), membership.shops.currency].filter(Boolean);
  if (isActive && activePlanLabel) {
    parts.push(activePlanLabel);
  }
  return parts.join(" · ");
}

export function useSwitchShopSheet({
  open,
  activeShopId,
  onSelectShop,
  onClose,
}: {
  open: boolean;
  activeShopId: string | null;
  onSelectShop: (shopId: string, name: string) => void;
  onClose: () => void;
}) {
  const [showCreateForm, setShowCreateForm] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  const titleId = useId();
  const { rendered, exiting, requestClose, finishExit } = usePresence(
    open,
    MOTION_EXIT_MS.sheet,
  );
  const close = useCallback(
    () => requestClose(() => closeRef.current()),
    [requestClose],
  );
  const active = open && rendered && !exiting;

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) setShowCreateForm(false);
  }, [open]);

  useEffect(() => {
    if (!active) return;

    const trigger = document.activeElement;
    sheetRef.current?.focus();

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !event.defaultPrevented) {
        close();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      if (trigger instanceof HTMLElement && trigger.isConnected) {
        trigger.focus();
      }
    };
  }, [active, close]);

  function handleSelectShop(shopId: string, name: string) {
    if (shopId !== activeShopId) {
      onSelectShop(shopId, name);
    }
    close();
  }

  return {
    sheetRef,
    titleId,
    rendered,
    exiting,
    requestClose: close,
    finishExit,
    showCreateForm,
    openCreateForm: () => setShowCreateForm(true),
    closeCreateForm: () => setShowCreateForm(false),
    handleSelectShop,
  };
}
