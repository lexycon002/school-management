// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ConfirmationDialog from "./ConfirmationDialog";

describe("ConfirmationDialog", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
      configurable: true,
      value: true,
    });
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  const renderDialog = async (
    onConfirm: () => Promise<boolean | void>,
    onCancel = vi.fn()
  ) => {
    await act(async () => {
      root.render(
        createElement(ConfirmationDialog, {
          open: true,
          title: "Confirm operation",
          description: createElement("p", null, "This operation changes a record."),
          confirmLabel: "Confirm",
          onCancel,
          onConfirm,
        })
      );
    });
    return onCancel;
  };

  it("cancels without calling the operation and restores focus", async () => {
    const trigger = document.createElement("button");
    document.body.appendChild(trigger);
    trigger.focus();
    const onConfirm = vi.fn(async () => true);
    const onCancel = await renderDialog(onConfirm);

    expect(document.activeElement?.textContent).toBe("Cancel");
    await act(async () => {
      container.querySelector<HTMLButtonElement>("button")?.click();
    });

    expect(onCancel).toHaveBeenCalledOnce();
    expect(onConfirm).not.toHaveBeenCalled();
    await act(async () => root.render(null));
    expect(document.activeElement).toBe(trigger);
    trigger.remove();
  });

  it("traps keyboard focus and cancels on Escape", async () => {
    const onCancel = await renderDialog(async () => true);
    const buttons = container.querySelectorAll("button");
    const cancelButton = buttons[0];
    const confirmButton = buttons[1];

    expect(document.activeElement).toBe(cancelButton);
    await act(async () => {
      document.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true })
      );
    });
    expect(document.activeElement).toBe(confirmButton);

    await act(async () => {
      document.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
      );
    });
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it("shows loading, prevents duplicate submission, and accepts once", async () => {
    let resolveOperation!: (value: boolean) => void;
    const operation = new Promise<boolean>((resolve) => {
      resolveOperation = resolve;
    });
    const onConfirm = vi.fn(() => operation);
    await renderDialog(onConfirm);
    const confirmButton = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent?.includes("Confirm")
    );
    expect(confirmButton).toBeDefined();

    await act(async () => {
      confirmButton?.click();
    });
    expect(confirmButton?.disabled).toBe(true);
    expect(container.textContent).toContain("Processing...");

    await act(async () => {
      confirmButton?.click();
      resolveOperation(true);
      await operation;
    });
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it("keeps the dialog open and announces an unsuccessful operation", async () => {
    const onConfirm = vi.fn().mockResolvedValue(false);
    const onCancel = await renderDialog(onConfirm);
    const confirmButton = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent?.includes("Confirm")
    );

    await act(async () => {
      confirmButton?.click();
      await Promise.resolve();
    });

    expect(onConfirm).toHaveBeenCalledOnce();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      "could not be completed"
    );
    expect(onCancel).not.toHaveBeenCalled();
  });
});
