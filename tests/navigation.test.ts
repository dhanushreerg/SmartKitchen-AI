import { existsSync, readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import {
  DESKTOP_CENTER_IDS,
  NAV_ITEMS,
  START_COOKING,
  isNavItemActive,
  navItemsById,
  routePathOf,
} from "../src/lib/navigation";

const APP_DIR = path.join(process.cwd(), "src", "app");

/** A static route exists when its page.tsx is present. */
function routeExists(routePath: string): boolean {
  const segments = routePath === "/" ? [] : routePath.split("/").filter(Boolean);
  return existsSync(path.join(APP_DIR, ...segments, "page.tsx"));
}

function itemById(id: string) {
  const item = NAV_ITEMS.find((candidate) => candidate.id === id);
  if (!item) throw new Error(`Missing nav item ${id}`);
  return item;
}

describe("global navigation", () => {
  it("every navigation link points to an existing route", () => {
    for (const item of NAV_ITEMS) {
      const route = routePathOf(item.href);
      expect(routeExists(route), `broken link for ${item.label}: ${route}`).toBe(true);
    }
  });

  it("hash links target sections that exist on the landing page", () => {
    const landing = readFileSync(path.join(process.cwd(), "src/components/home/landing.tsx"), "utf8");
    for (const item of NAV_ITEMS.filter((candidate) => candidate.section)) {
      expect(landing).toContain(`id="${item.section}"`);
    }
  });

  it("desktop centre navigation matches the reference layout", () => {
    expect(navItemsById(DESKTOP_CENTER_IDS).map((item) => item.label)).toEqual([
      "Home",
      "Explore Recipes",
      "Features",
      "How It Works",
    ]);
  });

  it("Start Cooking leads to the ingredient input workflow", () => {
    expect(START_COOKING.href).toBe("/pantry");
    expect(routeExists("/pantry")).toBe(true);
  });

  it("Recipe Generation has its own page", () => {
    expect(itemById("generate").href).toBe("/generate");
    expect(routeExists("/generate")).toBe(true);
  });

  it("highlights the current page", () => {
    const home = itemById("home");
    const explore = itemById("explore");
    const profile = itemById("profile");
    const features = itemById("features");
    expect(isNavItemActive(home, "/", null)).toBe(true);
    expect(isNavItemActive(home, "/pantry", null)).toBe(false);
    expect(isNavItemActive(explore, "/recipes/12", null)).toBe(true);
    expect(isNavItemActive(profile, "/profile", null)).toBe(true);
    expect(isNavItemActive(features, "/", "features")).toBe(true);
    expect(isNavItemActive(features, "/recipes", "features")).toBe(false);
    expect(isNavItemActive(home, "/", "features")).toBe(false);
  });
});
