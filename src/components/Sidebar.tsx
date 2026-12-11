"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import {
  LayoutDashboard,
  Users,
  ArrowRightLeft,
  BarChart3,
  Activity,
  Package,
  ShoppingCart,
  History,
  LogOut,
  Boxes,
  Building2,
  Menu,
  X,
} from "lucide-react";
import { signOut } from "@/lib/auth-client";
import { ThemeToggle } from "@/components/ThemeToggle";

type SidebarItem = {
  name: string;
  href: string;
  icon: React.ElementType;
};

const superAdminNav: SidebarItem[] = [
  { name: "Overview", href: "/super-admin/overview", icon: LayoutDashboard },
  { name: "Point of Sale", href: "/sales", icon: ShoppingCart },
  { name: "Sales History", href: "/sales/history", icon: History },
  { name: "Branches", href: "/super-admin/branches", icon: Building2 },
  { name: "Users", href: "/super-admin/users", icon: Users },
  { name: "Stock", href: "/super-admin/stock", icon: Package },
  { name: "Transfer", href: "/super-admin/transfer", icon: ArrowRightLeft },
  { name: "Activity", href: "/super-admin/activity", icon: Activity },
  { name: "Reports", href: "/super-admin/reports", icon: BarChart3 },
];

const mainAdminNav: SidebarItem[] = [
  { name: "Overview", href: "/main-admin/overview", icon: LayoutDashboard },
  { name: "Stock", href: "/main-admin/stock", icon: Package },
  { name: "Transfer", href: "/main-admin/transfer", icon: ArrowRightLeft },
  { name: "Sales History", href: "/main-admin/sales-history", icon: History },
  { name: "Reports", href: "/main-admin/reports", icon: BarChart3 },
];

const salesNav: SidebarItem[] = [
  { name: "Point of Sale", href: "/sales", icon: ShoppingCart },
  { name: "Sales History", href: "/sales/history", icon: History },
];

export function Sidebar({ role }: { role: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (mobileOpen) {
      wasOpenRef.current = true;
      closeButtonRef.current?.focus();
      const onKeyDown = (event: KeyboardEvent) => {
        if (event.key === "Escape") {
          setMobileOpen(false);
        }
      };
      window.addEventListener("keydown", onKeyDown);
      return () => window.removeEventListener("keydown", onKeyDown);
    } else if (wasOpenRef.current) {
      wasOpenRef.current = false;
      menuButtonRef.current?.focus();
    }
  }, [mobileOpen]);

  let navItems: SidebarItem[] = [];
  if (role === "SUPER_ADMIN") navItems = superAdminNav;
  else if (role === "MAIN_ADMIN") navItems = mainAdminNav;
  else if (role === "SALES") navItems = salesNav;

  const handleLogout = async () => {
    await signOut({
      fetchOptions: {
        onSuccess: () => {
          router.push("/login");
        },
      },
    });
  };

  const navContent = (
    <>
      <div className="flex h-16 items-center justify-between border-b border-zinc-200/80 px-5 dark:border-zinc-800/80">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-500/30">
            <Boxes className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold tracking-tight text-zinc-900 dark:text-zinc-100">Stock Mgmt</p>
            <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              {role.replace("_", " ")}
            </p>
          </div>
        </div>
        <button
          ref={closeButtonRef}
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-200/60 dark:text-zinc-400 dark:hover:bg-zinc-800 lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {navItems.map((item) => {
          const isActive =
            item.href === "/sales"
              ? pathname === "/sales"
              : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={cn(
                "group flex items-center rounded-xl px-3 py-2.5 text-sm font-medium transition-all",
                isActive
                  ? "bg-indigo-600/10 text-indigo-600 shadow-xs dark:bg-indigo-500/15 dark:text-indigo-400"
                  : "text-zinc-600 hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-100"
              )}
            >
              <item.icon
                className={cn(
                  "mr-3 h-4 w-4 shrink-0 transition-colors",
                  isActive
                    ? "text-indigo-600 dark:text-indigo-400"
                    : "text-zinc-400 group-hover:text-zinc-700 dark:text-zinc-500 dark:group-hover:text-zinc-300"
                )}
              />
              {item.name}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-zinc-200/80 p-4 dark:border-zinc-800/80">
        <div className="mb-3 flex items-center justify-between rounded-xl bg-zinc-100/80 px-3 py-2 dark:bg-zinc-800/50">
          <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Theme
          </span>
          <ThemeToggle />
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center rounded-xl px-3 py-2.5 text-sm font-medium text-zinc-600 transition-colors hover:bg-red-50 hover:text-red-600 dark:text-zinc-400 dark:hover:bg-red-950/30 dark:hover:text-red-400"
        >
          <LogOut className="mr-3 h-4 w-4" />
          Sign Out
        </button>
      </div>
    </>
  );

  return (
    <>
      {/* Mobile Top Bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-zinc-200/80 bg-white/90 px-4 backdrop-blur-md dark:border-zinc-800/80 dark:bg-zinc-900/90 lg:hidden">
        <div className="flex items-center gap-2.5">
          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => setMobileOpen(true)}
            className="rounded-lg p-1.5 text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
            aria-label="Open navigation"
            aria-expanded={mobileOpen}
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <Boxes className="h-4 w-4" />
            </div>
            <span className="text-sm font-bold text-zinc-900 dark:text-zinc-100">Stock Mgmt</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-zinc-100 px-2.5 py-1 text-[11px] font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
            {role.replace("_", " ")}
          </span>
          <ThemeToggle />
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
          className="fixed inset-0 z-50 flex lg:hidden"
        >
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900">
            {navContent}
          </aside>
        </div>
      )}

      {/* Desktop Sidebar */}
      <aside className="hidden h-screen w-64 shrink-0 flex-col border-r border-zinc-200/80 bg-white dark:border-zinc-800/80 dark:bg-zinc-900 lg:flex">
        {navContent}
      </aside>
    </>
  );
}
