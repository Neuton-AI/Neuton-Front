import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { CreateShopForm } from "../components/MeTab/CreateShopForm/CreateShopForm";

it.each(["{Enter}", "[Space]", "{ArrowDown}", "{ArrowUp}"])(
  "opens with %s and restores focus on Escape",
  async (key) => {
    const user = userEvent.setup();
    render(<CreateShopForm busy={false} onSubmit={vi.fn()} />);
    await user.tab();
    await user.tab();
    const trigger = screen.getByRole("button", { name: "Country" });
    expect(trigger).toHaveFocus();

    await user.keyboard(key);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("combobox", { name: "Search countries" })).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAccessibleDescription("United States");
    expect(screen.queryByRole("listbox")).toBeNull();
  },
);

it("tracks an active option separately from the selection and guards form submission", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  render(<CreateShopForm busy={false} onSubmit={onSubmit} />);
  await user.type(screen.getByRole("textbox", { name: "Shop name" }), "Bakery");
  await user.tab();
  const trigger = screen.getByRole("button", { name: "Country" });
  await user.keyboard("{ArrowDown}");

  const search = screen.getByRole("combobox");
  const firstOption = screen.getByRole("option", { name: "Afghanistan" });
  expect(search).toHaveAttribute("aria-activedescendant", firstOption.id);
  expect(firstOption).toHaveAttribute("aria-selected", "false");
  expect(screen.getByRole("option", { name: "United States" })).toHaveAttribute("aria-selected", "true");
  await user.keyboard("{ArrowDown}");
  expect(search).toHaveAttribute("aria-activedescendant", screen.getByRole("option", { name: "Åland Islands" }).id);
  await user.keyboard("{ArrowUp}");
  expect(search).toHaveAttribute("aria-activedescendant", firstOption.id);

  await user.type(search, "qqqq");
  expect(screen.getByRole("status")).toHaveTextContent("No countries found");
  expect(search).not.toHaveAttribute("aria-activedescendant");
  await user.keyboard("{Enter}");
  expect(search).toHaveFocus();
  expect(onSubmit).not.toHaveBeenCalled();

  await user.clear(search);
  await user.type(search, "spain");
  expect(screen.getByRole("status")).toHaveTextContent("1 country found");
  expect(search).toHaveAttribute("aria-activedescendant", screen.getByRole("option", { name: "Spain" }).id);
  await user.keyboard("{Enter}");
  expect(trigger).toHaveAccessibleDescription("Spain");
  expect(trigger).toHaveFocus();
  expect(onSubmit).not.toHaveBeenCalled();
  await user.tab();
  await user.keyboard("{Enter}");
  expect(onSubmit).toHaveBeenCalledWith({ name: "Bakery", countryCode: "ES" });
});

it("leaves the picker in both tab directions and closes it while busy", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  const { rerender } = render(<CreateShopForm busy={false} onSubmit={onSubmit} />);
  const shopName = screen.getByRole("textbox", { name: "Shop name" });
  const trigger = screen.getByRole("button", { name: "Country" });
  await user.type(shopName, "Bakery");
  await user.click(trigger);
  await user.tab();
  expect(screen.getByRole("button", { name: "Create shop" })).toHaveFocus();
  expect(screen.queryByRole("listbox")).toBeNull();

  await user.click(trigger);
  await user.tab({ shift: true });
  expect(shopName).toHaveFocus();
  expect(screen.queryByRole("listbox")).toBeNull();
  expect(trigger).toHaveAccessibleDescription("United States");

  await user.click(trigger);
  rerender(<CreateShopForm busy onSubmit={onSubmit} />);
  expect(trigger).toBeDisabled();
  expect(screen.queryByRole("listbox")).toBeNull();
  rerender(<CreateShopForm busy={false} onSubmit={onSubmit} />);
  expect(trigger).toHaveAttribute("aria-expanded", "false");
});
