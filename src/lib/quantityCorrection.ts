export function parseQuantityCorrection(text: string): number | null {
  if (!/^(?:\d+(?:\.\d{1,3})?|\.\d{1,3})$/.test(text.trim())) return null;
  const quantity = Number(text);
  return quantity > 0 && quantity <= 999999999.999 ? quantity : null;
}
