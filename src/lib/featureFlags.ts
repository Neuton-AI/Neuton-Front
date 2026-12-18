function parseBooleanEnv(value: string | undefined, defaultValue: boolean): boolean {
  if (value === undefined) return defaultValue;
  const normalized = value.trim().toLowerCase();
  if (normalized === "") return defaultValue;
  if (normalized === "false" || normalized === "0") return false;
  if (normalized === "true" || normalized === "1") return true;
  return defaultValue;
}

/**
 * Controls whether inventory UI and marketing copy are visible to users.
 * Underlying inventory tracking, API contracts, and cache invalidation stay active regardless.
 */
export function isInventoryEnabled(): boolean {
  return parseBooleanEnv(import.meta.env.VITE_ENABLE_INVENTORY, true);
}
