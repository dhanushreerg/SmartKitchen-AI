/**
 * Single source of truth for the global navigation bar.
 * GlobalNavbar renders from this config, and tests verify every href resolves.
 */

export type NavIconKey =
  | "home"
  | "explore"
  | "features"
  | "how"
  | "pantry"
  | "generate"
  | "nutrition"
  | "meal-plan"
  | "intelligence"
  | "profile";

export interface NavItem {
  id: string;
  label: string;
  href: string;
  icon: NavIconKey;
  /** Landing-page section this item scrolls to (drives the active highlight). */
  section?: "features" | "how-it-works";
}

export const NAV_ITEMS: NavItem[] = [
  { id: "home", label: "Home", href: "/", icon: "home" },
  { id: "explore", label: "Explore Recipes", href: "/recipes", icon: "explore" },
  { id: "features", label: "Features", href: "/#features", icon: "features", section: "features" },
  { id: "how-it-works", label: "How It Works", href: "/#how-it-works", icon: "how", section: "how-it-works" },
  { id: "pantry", label: "Pantry", href: "/pantry", icon: "pantry" },
  { id: "generate", label: "Recipe Generation", href: "/generate", icon: "generate" },
  { id: "nutrition", label: "Nutrition Blueprint", href: "/nutrition", icon: "nutrition" },
  { id: "meal-plan", label: "Weekly Meal Planner", href: "/meal-plan", icon: "meal-plan" },
  { id: "intelligence", label: "Food Intelligence", href: "/intelligence", icon: "intelligence" },
  { id: "profile", label: "Chef Profile", href: "/profile", icon: "profile" },
];

/** Items shown in the centre of the desktop bar (matches the reference layout). */
export const DESKTOP_CENTER_IDS = ["home", "explore", "features", "how-it-works"];
/** Items shown on the right of the desktop bar, before the Start Cooking button. */
export const DESKTOP_ACCOUNT_IDS = ["profile"];
/** Landing sections that are observed to highlight Features / How It Works. */
export const LANDING_SECTION_IDS = ["features", "how-it-works"] as const;

export const START_COOKING = { label: "Start Cooking", href: "/pantry" } as const;

export function navItemsById(ids: readonly string[]): NavItem[] {
  return ids
    .map((id) => NAV_ITEMS.find((item) => item.id === id))
    .filter((item): item is NavItem => item !== undefined);
}

/** Path portion of a navigation href (strips any #hash). */
export function routePathOf(href: string): string {
  return href.split("#")[0] || "/";
}

/**
 * Decides whether a nav item represents the current page.
 * - Home is active on the landing page when no landing section is in view.
 * - Features / How It Works are active while their landing section is in view.
 * - Other routes are active for their own path and any nested path.
 */
export function isNavItemActive(item: NavItem, pathname: string, activeSection: string | null): boolean {
  if (item.section) return pathname === "/" && activeSection === item.section;
  if (item.href === "/") return pathname === "/" && (activeSection == null || activeSection === "home");
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}
