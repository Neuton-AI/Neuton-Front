import { renderHookWithProviders } from "@/test/render";
import { act } from "@testing-library/react";
import type { FormEvent } from "react";
import { expect, it, vi } from "vitest";
import { useCreateShopForm } from "../components/MeTab/CreateShopForm/CreateShopForm.module";
it("requires a country code, normalizes shop details and prevents calls while busy", () => {
  const submit = vi.fn();
  const event = { preventDefault: vi.fn() } as unknown as FormEvent;
  const { result, rerender } = renderHookWithProviders(
    ({ busy }) => useCreateShopForm({ busy, onSubmit: submit }),
    { initialProps: { busy: false } },
  );
  act(() => result.current.handleSubmit(event));
  expect(submit).not.toHaveBeenCalled();
  act(() => result.current.handleFieldChange("name", " Bakery "));
  act(() => result.current.handleSubmit(event));
  expect(submit).not.toHaveBeenCalled();
  act(() => result.current.handleFieldChange("countryCode", "12"));
  act(() => result.current.handleSubmit(event));
  expect(submit).not.toHaveBeenCalled();
  act(() => result.current.handleFieldChange("countryCode", "il"));
  act(() => result.current.handleSubmit(event));
  expect(submit).toHaveBeenCalledWith({ name: "Bakery", countryCode: "IL" });
  submit.mockClear();
  rerender({ busy: true });
  act(() => result.current.handleSubmit(event));
  expect(submit).not.toHaveBeenCalled();
});
