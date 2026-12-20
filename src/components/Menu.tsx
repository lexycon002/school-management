"use client";

import Link from "next/link";
import { signOut } from "next-auth/react";
import { usePathname } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import {
  dashboardNavigationGroups,
  getDashboardNavigationHref,
  type DashboardRole,
} from "@/lib/dashboardNavigation";

type MenuProps = {
  role: DashboardRole;
  collapsed: boolean;
  onNavigate: () => void;
};

export default function Menu({ role, collapsed, onNavigate }: MenuProps) {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Main navigation"
      className="min-h-0 flex-1 overflow-y-auto px-3 py-4"
    >
      {dashboardNavigationGroups.map((group) => {
        const items = group.items.filter(
          (item) =>
            item.roles.includes(role) &&
            !item.unavailable &&
            (Boolean(item.href) || Boolean(item.action))
        );
        if (items.length === 0) return null;

        return (
          <section key={group.label} className="mb-5">
            <h2
              className={[
                "mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400",
                collapsed ? "lg:hidden" : "",
              ].join(" ")}
            >
              {group.label}
            </h2>
            <ul className="space-y-1">
              {items.map((item) => {
                const Icon = item.icon;
                const href = getDashboardNavigationHref(item, role);
                const className = [
                  "flex min-h-10 items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors",
                  collapsed ? "lg:justify-center lg:px-2" : "",
                ].join(" ");

                if (item.action === "logout") {
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        title={collapsed ? item.label : undefined}
                        aria-label={collapsed ? item.label : undefined}
                        className={`${className} w-full text-slate-200 hover:bg-rose-500/15 hover:text-rose-200`}
                        onClick={() => {
                          onNavigate();
                          void signOut({ callbackUrl: "/sign-in" });
                        }}
                      >
                        <Icon aria-hidden="true" size={18} className="shrink-0" />
                        <span className={collapsed ? "lg:hidden" : ""}>{item.label}</span>
                      </button>
                    </li>
                  );
                }

                if (item.unavailable || !href) {
                  return (
                    <li key={item.id}>
                      <div
                        aria-disabled="true"
                        title={item.unavailable}
                        className={`${className} cursor-not-allowed text-slate-400`}
                      >
                        <Icon aria-hidden="true" size={18} className="shrink-0" />
                        <span className={collapsed ? "lg:hidden" : ""}>
                          <span className="block">{item.label}</span>
                          {!collapsed && (
                            <span className="mt-0.5 block text-[10px] text-slate-400">
                              Not implemented
                            </span>
                          )}
                        </span>
                      </div>
                    </li>
                  );
                }

                const active =
                  pathname !== null &&
                  (pathname === href ||
                    (item.id !== "dashboard" &&
                      pathname.startsWith(`${href}/`)));

                return (
                  <li key={item.id}>
                    <NavigationLink
                      href={href}
                      label={item.label}
                      Icon={Icon}
                      collapsed={collapsed}
                      active={active}
                      onNavigate={onNavigate}
                      className={className}
                    />
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </nav>
  );
}

function NavigationLink({
  href,
  label,
  Icon,
  collapsed,
  active,
  onNavigate,
  className,
}: {
  href: string;
  label: string;
  Icon: LucideIcon;
  collapsed: boolean;
  active: boolean;
  onNavigate: () => void;
  className: string;
}) {
  return (
    <Link
      href={href}
      title={collapsed ? label : undefined}
      aria-label={collapsed ? label : undefined}
      aria-current={active ? "page" : undefined}
      onClick={onNavigate}
      className={[
        className,
        active
          ? "bg-sky-400/15 font-semibold text-sky-100 ring-1 ring-sky-300/30"
          : "text-slate-200 hover:bg-white/10 hover:text-white",
      ].join(" ")}
    >
      <Icon aria-hidden="true" size={18} className="shrink-0" />
      <span className={collapsed ? "lg:hidden" : ""}>{label}</span>
    </Link>
  );
}
