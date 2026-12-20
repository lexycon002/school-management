"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { signOut } from "next-auth/react";
import {
  Bell,
  ChevronDown,
  Menu as MenuIcon,
  Search,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  dashboardNavigationGroups,
  getDashboardNavigationHref,
  isDashboardRole,
  type AdminReviewCounts,
} from "@/lib/dashboardNavigation";

type NavbarProps = {
  session: {
    user?: {
      name?: string | null;
      role?: string | null;
      image?: string | null;
    };
  } | null;
  pendingReviewCounts: AdminReviewCounts | null;
  onMobileMenuToggle: () => void;
};

export default function Navbar({
  session,
  pendingReviewCounts,
  onMobileMenuToggle,
}: NavbarProps) {
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const role = isDashboardRole(session?.user?.role)
    ? session.user.role
    : null;
  const displayName = session?.user?.name?.trim() || "Account";
  const initial = displayName.charAt(0).toUpperCase();
  const notificationCount = pendingReviewCounts
    ? pendingReviewCounts.students +
      pendingReviewCounts.teachers +
      pendingReviewCounts.parents
    : 0;

  const searchResults = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!role || !normalizedQuery) return [];

    return dashboardNavigationGroups
      .flatMap((group) => group.items)
      .filter(
        (item) =>
          item.href &&
          item.roles.includes(role) &&
          item.label.toLowerCase().includes(normalizedQuery)
      )
      .slice(0, 6);
  }, [query, role]);

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white shadow-sm">
      <div className="flex h-16 items-center gap-3 px-4 sm:px-6">
        <button
          type="button"
          aria-label="Open navigation menu"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 lg:hidden"
          onClick={onMobileMenuToggle}
        >
          <MenuIcon aria-hidden="true" size={21} />
        </button>

        <div className="relative min-w-0 flex-1 md:max-w-md">
          <label htmlFor="dashboard-search" className="sr-only">
            Search dashboard pages
          </label>
          <div className="flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 transition focus-within:border-sky-400 focus-within:bg-white focus-within:ring-2 focus-within:ring-sky-100">
            <Search aria-hidden="true" size={17} className="shrink-0 text-slate-400" />
            <input
              id="dashboard-search"
              type="search"
              autoComplete="off"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onFocus={() => setSearchOpen(true)}
              onKeyDown={(event) => {
                if (event.key === "Escape") setSearchOpen(false);
              }}
              placeholder="Search pages..."
              className="min-w-0 flex-1 bg-transparent text-sm text-slate-800 outline-none placeholder:text-slate-400"
            />
            <kbd className="hidden rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-400 sm:inline">
              Pages
            </kbd>
          </div>
          {searchOpen && query.trim() && (
            <div className="absolute left-0 right-0 top-12 z-50 overflow-hidden rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
              {searchResults.length > 0 ? (
                <ul aria-label="Dashboard search results">
                  {searchResults.map((item) => {
                    const Icon = item.icon;
                    if (!role) return null;
                    const href = getDashboardNavigationHref(item, role);
                    if (!href) return null;
                    return (
                      <li key={item.id}>
                        <Link
                          href={href}
                          onClick={() => {
                            setSearchOpen(false);
                            setQuery("");
                          }}
                          className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-sky-50 hover:text-sky-800"
                        >
                          <Icon aria-hidden="true" size={17} />
                          {item.label}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="px-3 py-3 text-sm text-slate-500">
                  No available pages match that search.
                </p>
              )}
            </div>
          )}
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-4">
          {pendingReviewCounts && role === "admin" && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label={`Application notifications${notificationCount ? `: ${notificationCount} pending` : ""}`}
                  className="relative flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100"
                >
                  <Bell aria-hidden="true" size={19} />
                  {notificationCount > 0 && (
                    <span className="absolute right-1 top-1 flex min-h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-semibold text-white">
                      {notificationCount > 99 ? "99+" : notificationCount}
                    </span>
                  )}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-72">
                <DropdownMenuLabel>Application reviews</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <ReviewNotification
                  href="/dashboard/admin/student-applications"
                  label="Student applications"
                  count={pendingReviewCounts.students}
                />
                <ReviewNotification
                  href="/dashboard/admin/teacher-applications"
                  label="Teacher applications"
                  count={pendingReviewCounts.teachers}
                />
                <ReviewNotification
                  href="/dashboard/admin/parent-registrations"
                  label="Parent registrations"
                  count={pendingReviewCounts.parents}
                />
                {notificationCount === 0 && (
                  <p className="px-2 py-2 text-xs text-slate-500">
                    No pending applications.
                  </p>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="Open account menu"
                className="flex items-center gap-2 rounded-xl p-1.5 text-left hover:bg-slate-100"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-sky-700 text-sm font-semibold text-white">
                  {initial}
                </span>
                <span className="hidden min-w-0 sm:block">
                  <span className="block max-w-36 truncate text-sm font-semibold text-slate-800">
                    {displayName}
                  </span>
                  <span className="block text-xs capitalize text-slate-500">
                    {role ?? "No role"}
                  </span>
                </span>
                <ChevronDown aria-hidden="true" size={15} className="hidden text-slate-400 sm:block" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel className="truncate">
                {displayName}
                <span className="mt-1 block text-xs font-normal capitalize text-slate-500">
                  {role ?? "No role"}
                </span>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={(event) => {
                  event.preventDefault();
                  void signOut({ callbackUrl: "/sign-in" });
                }}
                className="cursor-pointer text-rose-700 focus:text-rose-700"
              >
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {searchOpen && (
        <button
          type="button"
          tabIndex={-1}
          aria-label="Close search results"
          className="fixed inset-0 z-20 cursor-default"
          onClick={() => setSearchOpen(false)}
        />
      )}
    </header>
  );
}

function ReviewNotification({
  href,
  label,
  count,
}: {
  href: string;
  label: string;
  count: number;
}) {
  return (
    <DropdownMenuItem asChild>
      <Link
        href={href}
        className="flex cursor-pointer items-center justify-between gap-3"
      >
        <span>{label}</span>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
          {count}
        </span>
      </Link>
    </DropdownMenuItem>
  );
}
