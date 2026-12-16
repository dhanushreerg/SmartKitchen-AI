"use client";

import { Button } from "@/components/ui/button";
import {
  DESKTOP_ACCOUNT_IDS,
  DESKTOP_CENTER_IDS,
  LANDING_SECTION_IDS,
  NAV_ITEMS,
  START_COOKING,
  isNavItemActive,
  navItemsById,
  type NavIconKey,
  type NavItem,
} from "@/lib/navigation";
import { cn } from "@/lib/utils";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Activity,
  Brain,
  CalendarDays,
  ChefHat,
  Flame,
  Home,
  ListChecks,
  Menu,
  Refrigerator,
  Sparkles,
  UserRound,
  UtensilsCrossed,
  Wand2,
  X,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

const ICONS: Record<NavIconKey, LucideIcon> = {
  home: Home,
  explore: UtensilsCrossed,
  features: Sparkles,
  how: ListChecks,
  pantry: Refrigerator,
  generate: Wand2,
  nutrition: Activity,
  "meal-plan": CalendarDays,
  intelligence: Brain,
  profile: UserRound,
};

/** SmartKitchen AI logo. Always links to the landing page. */
export function BrandLogo({ compact = false, className }: { compact?: boolean; className?: string }) {
  return (
    <Link
      href="/"
      aria-label="SmartKitchen AI, go to Home"
      className={cn(
        "group inline-flex min-w-0 items-center gap-2.5 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-cream",
        className,
      )}
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-brand to-brand-deep text-ivory shadow-[0_8px_18px_rgba(240,100,36,0.28)] transition-transform duration-300 group-hover:-rotate-3 group-hover:scale-105">
        <ChefHat className="h-5 w-5" aria-hidden="true" />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-base font-extrabold tracking-tight text-ink">
          SmartKitchen <span className="text-brand-deep">AI</span>
        </span>
        {!compact && (
          <span className="hidden text-[11px] font-medium text-muted sm:block">Intelligent Cooking Assistant</span>
        )}
      </span>
    </Link>
  );
}

function DesktopNavLink({ item, active }: { item: NavItem; active: boolean }) {
  const Icon = ICONS[item.icon];
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative inline-flex items-center gap-2 whitespace-nowrap rounded-2xl px-3 py-2.5 text-sm font-semibold transition-colors duration-200 2xl:px-3.5",
        active ? "text-brand-deep" : "text-ink-soft hover:bg-peach/40 hover:text-ink",
      )}
    >
      <Icon className={cn("h-4 w-4 shrink-0", active ? "text-brand-deep" : "text-muted")} aria-hidden="true" />
      {item.label}
      {active && (
        <motion.span
          layoutId="global-nav-indicator"
          aria-hidden="true"
          className="absolute inset-x-3 -bottom-[7px] h-[3px] rounded-full bg-brand"
          transition={{ type: "spring", stiffness: 520, damping: 40 }}
        />
      )}
    </Link>
  );
}

function MobileNavLink({ item, active, onNavigate }: { item: NavItem; active: boolean; onNavigate: () => void }) {
  const Icon = ICONS[item.icon];
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-semibold transition-colors",
        active ? "bg-peach/70 text-brand-deep" : "text-ink hover:bg-peach/40",
      )}
    >
      <Icon className={cn("h-4 w-4", active ? "text-brand-deep" : "text-muted")} aria-hidden="true" />
      {item.label}
    </Link>
  );
}

/**
 * The one navigation bar for the whole application.
 * Desktop (xl and up): logo · centre links · Chef Profile · Start Cooking.
 * Tablet and mobile: logo · menu button, opening a dropdown with every destination.
 */
export function GlobalNavbar() {
  const pathname = usePathname();
  const reduce = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<string | null>(null);

  // Scroll-spy: highlight Features / How It Works while their landing section is in view.
  useEffect(() => {
    if (pathname !== "/") return;
    const visible = new Set<string>();
    const targets = LANDING_SECTION_IDS.map((id) => document.getElementById(id)).filter(
      (el): el is HTMLElement => el !== null,
    );
    if (targets.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        }
        setActiveSection(LANDING_SECTION_IDS.find((id) => visible.has(id)) ?? "home");
      },
      { rootMargin: "-35% 0px -50% 0px" },
    );
    targets.forEach((target) => observer.observe(target));
    return () => observer.disconnect();
  }, [pathname]);

  // Escape closes the mobile menu.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const centerItems = navItemsById(DESKTOP_CENTER_IDS);
  const accountItem = navItemsById(DESKTOP_ACCOUNT_IDS)[0];
  const isActive = (item: NavItem) => isNavItemActive(item, pathname, activeSection);

  return (
    <header className="sticky top-0 z-50 border-b border-line bg-cream/90 backdrop-blur-md">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-[70] focus:rounded-2xl focus:bg-ink focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-ivory"
      >
        Skip to content
      </a>

      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        <BrandLogo />

        <nav aria-label="Primary" className="hidden items-center gap-0.5 xl:flex 2xl:gap-1">
          {centerItems.map((item) => (
            <DesktopNavLink key={item.id} item={item} active={isActive(item)} />
          ))}
        </nav>

        <div className="hidden items-center gap-2 xl:flex">
          {accountItem && <DesktopNavLink item={accountItem} active={isActive(accountItem)} />}
          <Link href={START_COOKING.href}>
            <Button size="md" className="whitespace-nowrap">
              <Flame className="h-4 w-4" aria-hidden="true" />
              {START_COOKING.label}
            </Button>
          </Link>
        </div>

        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls="mobile-navigation"
          aria-label={open ? "Close navigation menu" : "Open navigation menu"}
          className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-2xl border border-line-strong bg-ivory text-ink transition hover:border-brand/50 xl:hidden"
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={open ? "close" : "menu"}
              className="flex"
              initial={reduce ? false : { rotate: -90, opacity: 0 }}
              animate={{ rotate: 0, opacity: 1 }}
              exit={reduce ? undefined : { rotate: 90, opacity: 0 }}
              transition={{ duration: 0.15 }}
            >
              {open ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
            </motion.span>
          </AnimatePresence>
        </button>
      </div>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id="mobile-navigation"
            initial={reduce ? false : { height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={reduce ? undefined : { height: 0, opacity: 0 }}
            transition={{ duration: 0.24, ease: "easeOut" }}
            className="overflow-hidden border-t border-line bg-ivory xl:hidden"
          >
            <nav aria-label="Mobile navigation" className="mx-auto flex max-w-7xl flex-col gap-1 px-4 py-4 sm:px-6">
              {NAV_ITEMS.map((item) => (
                <MobileNavLink key={item.id} item={item} active={isActive(item)} onNavigate={() => setOpen(false)} />
              ))}
              <Link href={START_COOKING.href} onClick={() => setOpen(false)} className="mt-3">
                <Button className="w-full" size="lg">
                  <Flame className="h-4 w-4" aria-hidden="true" />
                  {START_COOKING.label}
                </Button>
              </Link>
            </nav>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}

