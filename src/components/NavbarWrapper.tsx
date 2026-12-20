"use client";

import { useSession } from "next-auth/react";
import Navbar from "./Navbar"
import type { AdminReviewCounts } from "@/lib/dashboardNavigation";

type NavbarWrapperProps = {
  pendingReviewCounts: AdminReviewCounts | null;
  onMobileMenuToggle: () => void;
};

export default function NavbarWrapper({
  pendingReviewCounts,
  onMobileMenuToggle,
}: NavbarWrapperProps) {
  const { data: session } = useSession();
  return (
    <Navbar
      session={session}
      pendingReviewCounts={pendingReviewCounts}
      onMobileMenuToggle={onMobileMenuToggle}
    />
  );
}
