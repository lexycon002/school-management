"use client";

import { useState, type ReactNode } from "react";
import { PanelLeftClose, PanelLeftOpen, School, X } from "lucide-react";
import Menu from "@/components/Menu";
import NavbarWrapper from "@/components/NavbarWrapper";
import type { AdminReviewCounts, DashboardRole } from "@/lib/dashboardNavigation";

type DashboardShellProps = {
  children: ReactNode;
  role: DashboardRole;
  pendingReviewCounts: AdminReviewCounts | null;
};

export default function DashboardShell({
  children,
  role,
  pendingReviewCounts,
}: DashboardShellProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const toggleMobileMenu = () => setMobileMenuOpen((isOpen) => !isOpen);
  const closeMobileMenu = () => setMobileMenuOpen(false);

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 lg:flex">
      {mobileMenuOpen && (
        <button
          type="button"
          aria-label="Close navigation menu"
          className="fixed inset-0 z-40 bg-slate-950/40 lg:hidden"
          onClick={closeMobileMenu}
        />
      )}

      <aside
        className={[
          "fixed inset-y-0 left-0 z-50 flex h-screen w-72 flex-col border-r border-[#26384f] bg-[#0b1b31] text-slate-100 shadow-xl transition-all duration-200",
          "lg:sticky lg:top-0 lg:z-20 lg:translate-x-0 lg:shadow-none",
          sidebarCollapsed ? "lg:w-20" : "lg:w-64",
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full",
        ].join(" ")}
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-[#26384f] px-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-600 text-white">
              <School aria-hidden="true" size={21} />
            </span>
            {!sidebarCollapsed && (
              <div className="min-w-0 lg:block">
                <p className="truncate text-sm font-bold text-white">School Management</p>
                <p className="text-xs text-slate-300">Administration</p>
              </div>
            )}
          </div>
          <button
            type="button"
            aria-label="Close navigation menu"
            className="rounded-lg p-2 text-slate-300 hover:bg-white/10 hover:text-white lg:hidden"
            onClick={closeMobileMenu}
          >
            <X size={18} />
          </button>
          <button
            type="button"
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="hidden rounded-lg p-2 text-slate-300 hover:bg-white/10 hover:text-white lg:inline-flex"
            onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
          >
            {sidebarCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>
        </div>

        <Menu
          role={role}
          collapsed={sidebarCollapsed}
          onNavigate={closeMobileMenu}
        />
        <div className="mt-auto border-t border-[#26384f] px-4 py-3 text-xs text-slate-300">
          {!sidebarCollapsed && <span>School Management System</span>}
        </div>
      </aside>

      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        <NavbarWrapper
          pendingReviewCounts={pendingReviewCounts}
          onMobileMenuToggle={toggleMobileMenu}
        />
        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
