import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";

export function useLandingPage() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { hash, state } = useLocation();
  const returnTo = (state as { from?: string } | null)?.from;
  useEffect(() => {
    if (!hash) return;
    const target = document.getElementById(hash.slice(1));
    if (target && typeof target.scrollIntoView === "function") {
      target.scrollIntoView();
    }
  }, [hash]);
  return {
    menuOpen,
    returnTo,
    handleToggleMenu: () => setMenuOpen((open) => !open),
    handleCloseMenu: () => setMenuOpen(false),
  };
}
