"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "react-toastify";
import { setClassActive } from "@/lib/actions";
import ConfirmationDialog from "@/components/ConfirmationDialog";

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
  const [isSaving, setIsSaving] = useState(false);
  const [pendingStatus, setPendingStatus] = useState<boolean | null>(null);

  const updateStatus = async () => {
    if (pendingStatus === null) return false;
    setIsSaving(true);
    try {
      const result = await setClassActive({ id, isActive: pendingStatus });
      if (!result.success) {
        toast.error(result.error ?? "Unable to update class status.");
        return false;
      }

      toast.success(`${name} ${pendingStatus ? "activated" : "deactivated"}.`);
      router.refresh();
      return true;
    } catch {
      toast.error("Unable to update class status. Please try again.");
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <button
        type="button"
        disabled={isSaving}
        onClick={() => setPendingStatus(!isActive)}
        aria-label={`${isActive ? "Deactivate" : "Activate"} ${name}`}
        className="rounded-full border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 disabled:opacity-50"
      >
        {isSaving ? "Saving..." : isActive ? "Deactivate" : "Activate"}
      </button>
      <ConfirmationDialog
        open={pendingStatus !== null}
        title={`${pendingStatus ? "Activate" : "Deactivate"} ${name}?`}
        description={<p>This changes whether the class arm is available for use.</p>}
        confirmLabel={pendingStatus ? "Activate class" : "Deactivate class"}
        onCancel={() => setPendingStatus(null)}
        onConfirm={updateStatus}
      />
    </>
  );
}
