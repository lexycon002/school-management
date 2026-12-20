"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "react-toastify";
import { setClassActive } from "@/lib/actions";

export default function ClassStatusAction({
  id,
  name,
  isActive,
}: {
  id: number;
  name: string;
  isActive: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const toggleStatus = () => {
    const nextIsActive = !isActive;
    if (
      !window.confirm(
        `${nextIsActive ? "Activate" : "Deactivate"} ${name}?`
      )
    ) {
      return;
    }

    startTransition(async () => {
      try {
        const result = await setClassActive({ id, isActive: nextIsActive });
        if (!result.success) {
          toast.error(result.error ?? "Unable to update class status.");
          return;
        }

        toast.success(`${name} ${nextIsActive ? "activated" : "deactivated"}.`);
        router.refresh();
      } catch {
        toast.error("Unable to update class status. Please try again.");
      }
    });
  };

  return (
    <button
      type="button"
      disabled={isPending}
      onClick={toggleStatus}
      aria-label={`${isActive ? "Deactivate" : "Activate"} ${name}`}
      className="rounded-full border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 disabled:opacity-50"
    >
      {isPending ? "Saving..." : isActive ? "Deactivate" : "Activate"}
    </button>
  );
}
