"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

export type ConfirmationDialogProps = {
  open: boolean;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  confirmVariant?: "primary" | "danger";
  onCancel: () => void;
  onConfirm: () => Promise<boolean | void>;
};

export default function ConfirmationDialog({
  open,
  title,
  description,
  confirmLabel,
  confirmVariant = "primary",
  onCancel,
  onConfirm,
}: ConfirmationDialogProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const submittingRef = useRef(false);
  const cancelRef = useRef(onCancel);

  cancelRef.current = onCancel;

  useEffect(() => {
    if (!open) return;

    const previousFocus = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    setError("");
    cancelButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (!submittingRef.current) cancelRef.current();
        return;
      }

      if (event.key !== "Tab") return;
      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (!focusable?.length) {
        event.preventDefault();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, [open]);

  const cancel = () => {
    if (submittingRef.current) return;
    setError("");
    onCancel();
  };

  const confirm = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setIsSubmitting(true);
    setError("");
    try {
      const succeeded = await onConfirm();
      if (succeeded === false) {
        setError("The action could not be completed. Please review the message and try again.");
      } else {
        onCancel();
      }
    } catch {
      setError("The action could not be completed. Please try again.");
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  if (!open) return null;

  const confirmStyle =
    confirmVariant === "danger"
      ? "bg-red-700 text-white hover:bg-red-800 focus-visible:ring-red-300"
      : "bg-slate-900 text-white hover:bg-slate-800 focus-visible:ring-slate-300";

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-4">
      <div
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirmation-dialog-title"
        aria-describedby="confirmation-dialog-description"
        aria-busy={isSubmitting}
        className="w-full max-w-lg rounded-xl border border-slate-200 bg-[#faf9f6] p-6 text-slate-900 shadow-2xl"
      >
        <h2 id="confirmation-dialog-title" className="text-lg font-semibold text-slate-950">
          {title}
        </h2>
        <div
          id="confirmation-dialog-description"
          className="mt-3 space-y-2 text-sm leading-6 text-slate-700"
        >
          {description}
        </div>
        {error && (
          <p role="alert" className="mt-4 rounded-md bg-red-50 p-3 text-sm text-red-800">
            {error}
          </p>
        )}
        <div className="mt-6 flex justify-end gap-3">
          <button
            ref={cancelButtonRef}
            type="button"
            disabled={isSubmitting}
            onClick={cancel}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => void confirm()}
            className={`rounded-lg px-4 py-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-60 ${confirmStyle}`}
          >
            <span aria-live="polite">
              {isSubmitting ? "Processing..." : confirmLabel}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
