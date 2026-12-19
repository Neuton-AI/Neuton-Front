import { ConfirmDialog } from "@/components/ConfirmDialog/ConfirmDialog";
import { useState } from "react";
import { renderWithRouter } from "@/test/render";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

/**
 * The delete confirmation is the last thing between a tap and an irreversible
 * action, so what it promises matters: it names itself for assistive tech,
 * dismisses on Escape and on a scrim tap without confirming, traps focus, and
 * only fires onConfirm from the destructive button.
 */

function renderDialog(
  overrides: Partial<Parameters<typeof ConfirmDialog>[0]> = {},
) {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  const result = renderWithRouter(
    <ConfirmDialog
      open
      title="Delete this order?"
      description="It stays on your records."
      confirmLabel="Delete order"
      onConfirm={onConfirm}
      onCancel={onCancel}
      {...overrides}
    />,
  );
  return { onConfirm, onCancel, ...result };
}

describe("ConfirmDialog", () => {
  it("is a labelled modal dialog", () => {
    renderDialog();

    const dialog = screen.getByRole("dialog", { name: "Delete this order?" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(screen.getByText("It stays on your records.")).toBeInTheDocument();
  });

  it("renders nothing at all when closed", () => {
    renderDialog({ open: false });

    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("confirms from the destructive button", async () => {
    const user = userEvent.setup();
    const { onConfirm, onCancel } = renderDialog();

    await user.click(screen.getByRole("button", { name: "Delete order" }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("cancels without confirming after its exit", async () => {
    const user = userEvent.setup();
    const { onConfirm, onCancel, container } = renderDialog();

    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
    const dialog = container.querySelector('[role="dialog"]');
    expect(dialog).toHaveAttribute("data-exiting", "true");
    expect(dialog?.parentElement).toHaveAttribute("aria-hidden", "true");
    expect(document.body.style.overflow).not.toBe("hidden");
    await waitFor(() => expect(onCancel).toHaveBeenCalledTimes(1));
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("closes on Escape", async () => {
    const user = userEvent.setup();
    const { onConfirm, onCancel } = renderDialog();

    await user.keyboard("{Escape}");

    expect(onCancel).not.toHaveBeenCalled();
    await waitFor(() => expect(onCancel).toHaveBeenCalledTimes(1));
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("closes when the scrim is tapped", async () => {
    const user = userEvent.setup();
    const { onCancel } = renderDialog();

    await user.click(screen.getByRole("button", { name: "Close" }));

    expect(onCancel).not.toHaveBeenCalled();
    await waitFor(() => expect(onCancel).toHaveBeenCalledTimes(1));
  });

  it("ignores cancel requests while pending", async () => {
    const user = userEvent.setup();
    const { onCancel } = renderDialog({ pending: true });

    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Close" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("exits without calling onCancel when the parent closes it", async () => {
    const onCancel = vi.fn();
    const { rerender, container } = renderWithRouter(
      <ConfirmDialog
        open
        title="Delete this order?"
        description="It stays on your records."
        confirmLabel="Delete order"
        onConfirm={vi.fn()}
        onCancel={onCancel}
      />,
    );

    rerender(
      <ConfirmDialog
        open={false}
        title="Delete this order?"
        description="It stays on your records."
        confirmLabel="Delete order"
        onConfirm={vi.fn()}
        onCancel={onCancel}
      />,
    );

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(container.querySelector('[role="dialog"]')).toHaveAttribute(
      "data-exiting",
      "true",
    );
    await waitFor(() =>
      expect(container.querySelector('[role="dialog"]')).toBeNull(),
    );
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("finishes the exit early on a transitionend from the panel", async () => {
    const { onCancel, container } = renderDialog();

    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    const panel = container.querySelector<HTMLElement>('[role="dialog"]')!;
    const { fireEvent } = await import("@testing-library/react");
    fireEvent.transitionEnd(panel);

    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("restores trigger focus and scroll lock as soon as the exit starts", async () => {
    const user = userEvent.setup();
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Open confirmation
          </button>
          <ConfirmDialog
            open={open}
            title="Delete this order?"
            description="It stays on your records."
            confirmLabel="Delete order"
            onConfirm={() => setOpen(false)}
            onCancel={() => setOpen(false)}
          />
        </>
      );
    }
    renderWithRouter(<Harness />);
    const trigger = screen.getByRole("button", { name: "Open confirmation" });
    await user.click(trigger);
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
    expect(document.body.style.overflow).toBe("hidden");

    await user.keyboard("{Escape}");

    expect(trigger).toHaveFocus();
    expect(document.body.style.overflow).not.toBe("hidden");
  });

  it("lands focus on Cancel so the destructive button is not a stray Enter away", () => {
    renderDialog();

    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
  });

  it("locks background scroll while open and restores it on unmount", () => {
    const { unmount } = renderDialog();

    expect(document.body.style.overflow).toBe("hidden");

    unmount();
    expect(document.body.style.overflow).not.toBe("hidden");
  });

  it("wraps focus from the last control back to the first", async () => {
    const user = userEvent.setup();
    renderDialog();

    const cancel = screen.getByRole("button", { name: "Cancel" });
    const confirm = screen.getByRole("button", { name: "Delete order" });

    confirm.focus();
    await user.tab();

    // Focus must not escape the dialog into the page behind it.
    expect(cancel).toHaveFocus();
  });
});
