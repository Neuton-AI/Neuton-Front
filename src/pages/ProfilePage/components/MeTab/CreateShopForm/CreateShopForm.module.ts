import type { FormField } from "@/components/FormFields/schema";
import { validateFields } from "@/components/FormFields/schema";
import type { CreateShopBody } from "@/features/shops/shopsApi";
import { useState } from "react";

export function useCreateShopForm({
  busy,
  onSubmit,
}: {
  busy: boolean;
  onSubmit: (body: CreateShopBody) => void;
}) {
  const [name, setName] = useState("");
  const [countryCode, setCountryCode] = useState("");

  const formValues = { name, countryCode };
  const fields: readonly FormField<typeof formValues>[] = [
    {
      kind: "input",
      name: "name",
      id: "new-shop",
      label: "Shop name",
      dense: true,
      placeholder: "Sunday Bakes",
      minLength: 2,
      maxLength: 120,
      required: true,
    },
    {
      kind: "input",
      name: "countryCode",
      id: "new-shop-country",
      label: "Shop country code",
      hint: "Enter a two-letter country code, such as IL for Israel.",
      dense: true,
      autoComplete: "country",
      maxLength: 2,
      required: true,
    },
  ];
  const canSubmit = name.trim().length >= 2 && /^[A-Za-z]{2}$/.test(countryCode);
  const handleFieldChange = (field: keyof typeof formValues, value: string) => {
    if (field === "name") {
      setName(value);
    } else {
      setCountryCode(value);
    }
  };
  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || !canSubmit || Object.keys(validateFields(fields, formValues)).length) return;
    onSubmit({ name: name.trim(), countryCode: countryCode.toUpperCase() });
  };
  return { handleSubmit, fields, formValues, handleFieldChange, canSubmit };
}
export type CreateShopFormModel = ReturnType<typeof useCreateShopForm>;
