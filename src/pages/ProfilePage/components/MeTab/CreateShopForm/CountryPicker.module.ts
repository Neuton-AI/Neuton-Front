import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { countries, type Country } from "./countries";

export interface CountryPickerProps {
  countryCode: string;
  disabled: boolean;
  onChange: (code: string) => void;
}

function searchCountries(query: string) {
  const term = query.trim().toLowerCase();
  if (!term) return countries;

  const exactCode = countries.find(({ code }) => code.toLowerCase() === term);
  const matchingNames = countries.filter((country) =>
    country !== exactCode && country.name.toLowerCase().includes(term),
  );
  return exactCode ? [exactCode, ...matchingNames] : matchingNames;
}

export function useCountryPicker({ countryCode, disabled, onChange }: CountryPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const id = useId();
  const isOpen = open && !disabled;
  const selected = countries.find(({ code }) => code === countryCode);
  const matches = isOpen ? searchCountries(query) : [];

  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    search.current?.focus();
    function dismissOutside(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) {
        setOpen(false);
      }
    }
    document.addEventListener("pointerdown", dismissOutside, true);
    return () => document.removeEventListener("pointerdown", dismissOutside, true);
  }, [isOpen]);

  function toggle() {
    if (disabled) return;
    setQuery("");
    setOpen(!isOpen);
  }

  function choose(country: Country) {
    if (disabled) return;
    onChange(country.code);
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  return { root, trigger, search, id, isOpen, selected, matches, query, setQuery, toggle, choose };
}
