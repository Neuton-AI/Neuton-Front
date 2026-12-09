import { renderHookWithProviders } from "@/test/render";
import { act } from "@testing-library/react";
import type { FormEvent } from "react";
import { expect, it, vi } from "vitest";
import { useCreateShopForm } from "../components/MeTab/CreateShopForm/CreateShopForm.module";
it("defaults to US, validates the shop name and code, and blocks busy submissions", () => {
  const submit = vi.fn();
  const event = { preventDefault: vi.fn() } as unknown as FormEvent;
  const { result, rerender } = renderHookWithProviders(
    ({ busy }) => useCreateShopForm({ busy, onSubmit: submit }),
    { initialProps: { busy: false } },
  );
  act(() => result.current.handleSubmit(event));
  expect(submit).not.toHaveBeenCalled();
  act(() => result.current.setName(" Bakery "));
  act(() => result.current.handleSubmit(event));
  expect(submit).toHaveBeenCalledWith({ name: "Bakery", countryCode: "US" });
  submit.mockClear();
  act(() => result.current.setCountryCode("ZZ"));
  act(() => result.current.handleSubmit(event));
  expect(submit).not.toHaveBeenCalled();
  act(() => result.current.setCountryCode("IL"));
  act(() => result.current.handleSubmit(event));
  expect(submit).toHaveBeenCalledWith({ name: "Bakery", countryCode: "IL" });
  submit.mockClear();
  rerender({ busy: true });
  act(() => result.current.handleSubmit(event));
  expect(submit).not.toHaveBeenCalled();
});
