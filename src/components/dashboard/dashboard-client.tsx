"use client";

import { ChefPipMascot } from "@/components/mascot/chef-pot-mascot";
import { RecipeCard } from "@/components/recipes/recipe-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/client";
import { daysUntil, titleCase } from "@/lib/utils";
import type { RankedRecipe } from "@/types";
import {
  Activity,
  Brain,
  CalendarDays,
  Camera,
  ChefHat,
  Leaf,
  Plus,
  Refrigerator,
  Salad,
  ShoppingCart,
  Sparkles,
  UtensilsCrossed,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

const EMOJI: Record<string, string> = {
  egg: "🥚",
  tomato: "🍅",
  onion: "🧅",
  cheese: "🧀",
  bread: "🍞",
  spinach: "🥬",
  milk: "🥛",
  potato: "🥔",
  chicken: "🍗",
  garlic: "🧄",
  carrot: "🥕",
  rice: "🍚",
  pasta: "🍝",
};

interface PantryItem {
  id: number;
  name: string;
  canonicalName: string;
  quantity: number;
  unit: string;
  category: string;
  expiryDate: string | null;
}

interface Analytics {
  pantryCount: number;
  recipesPossible: number;
  readyToCook: number;
  almostReady: number;
  ingredientsNearExpiry: number;
  cookedThisWeek: number;
  wasteReductionTip: string;
}

export function DashboardClient() {
  const [pantry, setPantry] = useState<PantryItem[]>([]);
  const [recommended, setRecommended] = useState<RankedRecipe[]>([]);
  const [useBefore, setUseBefore] = useState<RankedRecipe[]>([]);
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [dietSummary, setDietSummary] = useState<string | null>(null);
  const [dietCount, setDietCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      await api("/api/seed").catch(() => null);
      const [ing, rec] = await Promise.all([
        api<{ items: PantryItem[] }>("/api/ingredients"),
        api<{
          recommended: RankedRecipe[];
          useBeforeExpiry: RankedRecipe[];
          analytics: Analytics;
        }>("/api/recommendations"),
      ]);
      setPantry(ing.items);
      setRecommended(rec.recommended);
      setUseBefore(rec.useBeforeExpiry);
      setAnalytics(rec.analytics);

      api<{ dietSummary: string[]; count: number }>("/api/diet/recommendations")
        .then((d) => {
          setDietSummary(d.dietSummary.length ? d.dietSummary.join(" · ") : "No restrictions");
          setDietCount(d.count);
        })
        .catch(() => null);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Failed to load dashboard");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#F06424]">
            My Kitchen Dashboard
          </p>
          <h1 className="mt-1 text-3xl font-extrabold text-[#30231D]">Your Smart Kitchen</h1>
          <p className="mt-1 text-sm text-[#76675D]">
            Pantry-aware recommendations powered by deterministic ranking, vision scanning &amp;
            personalized nutrition.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link href="/pantry">
            <Button>
              <Plus className="h-4 w-4" /> Add Ingredients
            </Button>
          </Link>
          <Link href="/scanner">
            <Button variant="outline">
              <Camera className="h-4 w-4 text-[#F06424]" /> Scan Fridge
            </Button>
          </Link>
        </div>
      </div>

      {message && (
        <div className="rounded-2xl border border-[#F3C8AE] bg-[#FFF1E6] px-4 py-3 text-sm text-[#30231D]">
          {message}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: "Pantry ingredients",
            value: analytics?.pantryCount ?? "—",
            icon: Refrigerator,
            tone: "bg-[#FFE1CF] text-[#C84B14]",
          },
          {
            label: "Recipes possible",
            value: analytics?.recipesPossible ?? "—",
            icon: UtensilsCrossed,
            tone: "bg-[#FFF1E6] text-[#F06424]",
          },
          {
            label: "Near expiry",
            value: analytics?.ingredientsNearExpiry ?? "—",
            icon: Leaf,
            tone: "bg-[#DDEBDD] text-[#234B30]",
          },
          {
            label: "Cooked this week",
            value: analytics?.cookedThisWeek ?? "—",
            icon: ChefHat,
            tone: "bg-[#FFE1CF]/70 text-[#30231D]",
          },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <Card key={stat.label}>
              <CardContent className="flex items-center gap-3.5 p-5">
                <div
                  className={`flex h-11 w-11 items-center justify-center rounded-2xl ${stat.tone}`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-2xl font-extrabold text-[#30231D]">
                    {loading ? "…" : stat.value}
                  </p>
                  <p className="text-xs font-medium text-[#76675D]">{stat.label}</p>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>My Ingredients</CardTitle>
            <Link href="/pantry" className="text-xs font-bold text-[#F06424]">
              Manage Pantry →
            </Link>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="space-y-2">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="skeleton h-12 rounded-2xl" />
                ))}
              </div>
            ) : pantry.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-[#E8D8C8] bg-[#FFF8F0]/70 p-6 text-center">
                <div className="flex justify-center">
                  <ChefPipMascot
                    size="sm"
                    mood="wave"
                    bubblePosition="top"
                    message="Your pantry is ready! Add what's in your kitchen or scan your fridge."
                  />
                </div>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <Link href="/pantry">
                    <Button size="sm">
                      <Plus className="h-3.5 w-3.5" /> Add Ingredients
                    </Button>
                  </Link>
                  <Link href="/scanner">
                    <Button size="sm" variant="outline">
                      <Camera className="h-3.5 w-3.5" /> Scan Fridge
                    </Button>
                  </Link>
                </div>
              </div>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {pantry.map((item) => {
                  const days = daysUntil(item.expiryDate);
                  return (
                    <div
                      key={item.id}
                      className="flex items-center gap-3 rounded-2xl border border-[#EFE3D5] bg-[#FFF8F0] px-3 py-2.5"
                    >
                      <span className="text-xl">{EMOJI[item.canonicalName] ?? "🥗"}</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-[#30231D]">
                          {titleCase(item.name)}
                        </p>
                        <p className="text-xs text-[#76675D]">
                          × {item.quantity} {item.unit}
                        </p>
                      </div>
                      {days != null && days <= 3 && (
                        <Badge variant="warning">{days <= 0 ? "Expired" : `${days}d`}</Badge>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Quick Actions</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            {[
              {
                href: "/pantry",
                title: "Add Ingredients",
                desc: "Manual pantry entry with normalization",
                icon: Plus,
              },
              {
                href: "/scanner",
                title: "Scan Fridge",
                desc: "Vision-powered ingredient detection",
                icon: Camera,
              },
              {
                href: "/recipes",
                title: "Explore Recipes",
                desc: "Run the matching & ranking engine",
                icon: UtensilsCrossed,
              },
              {
                href: "/generate",
                title: "Generate Recipe",
                desc: "AI recipe from your exact pantry",
                icon: Sparkles,
              },
              {
                href: "/diet",
                title: "Diet & Macros",
                desc: "Combinable diets & nutritional goals",
                icon: Salad,
              },
              {
                href: "/shopping-list",
                title: "Shopping List",
                desc: "Missing ingredients collected",
                icon: ShoppingCart,
              },
              {
                href: "/intelligence",
                title: "Predictive Food Intelligence",
                desc: "Spoilage forecast & counterfactuals",
                icon: Brain,
              },
              {
                href: "/meal-plan",
                title: "Weekly Meal Planner",
                desc: "7-day personalized menu & swaps",
                icon: CalendarDays,
              },
              {
                href: "/nutrition",
                title: "My Nutrition Blueprint",
                desc: "Mifflin-St Jeor calories & macros",
                icon: Activity,
              },
            ].map((action) => {
              const Icon = action.icon;
              return (
                <Link
                  key={action.title}
                  href={action.href}
                  className="rounded-2xl border border-[#EFE3D5] bg-[#FFF8F0]/60 p-4 transition hover:border-[#F47B43]/60 hover:bg-[#FFE1CF]/35"
                >
                  <Icon className="mb-2 h-5 w-5 text-[#F06424]" />
                  <p className="font-bold text-[#30231D]">{action.title}</p>
                  <p className="mt-1 text-xs text-[#76675D]">{action.desc}</p>
                </Link>
              );
            })}
          </CardContent>
        </Card>
      </div>

      <Card className="overflow-hidden border-[#CFE2CF] bg-[#DDEBDD]/35">
        <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#2F7A46] text-white">
              <Salad className="h-5 w-5" />
            </div>
            <div>
              <p className="font-bold text-[#30231D]">Your Diet-Based Recommendations</p>
              <p className="text-xs text-[#52463E]">
                {loading ? "Loading diet filters…" : dietSummary ?? "No restrictions selected"}
              </p>
              <p className="mt-1 text-xs font-medium text-[#234B30]">
                {loading ? "…" : dietCount != null ? `${dietCount} compliant recipes ready` : "—"}
              </p>
            </div>
          </div>
          <Link href="/diet">
            <Button variant="outline">Open Diet Profile</Button>
          </Link>
        </CardContent>
      </Card>

      {analytics?.wasteReductionTip && (
        <Card className="border-[#F3C8AE] bg-[#FFF1E6]/80">
          <CardContent className="flex items-start gap-3 p-5">
            <Leaf className="mt-0.5 h-5 w-5 text-[#27673B]" />
            <div>
              <p className="font-bold text-[#30231D]">Waste Reduction Insights</p>
              <p className="text-sm text-[#5C4D43]">{analytics.wasteReductionTip}</p>
            </div>
          </CardContent>
        </Card>
      )}

      <section>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-extrabold text-[#30231D]">Recommended for you</h2>
          <Link href="/recipes" className="text-sm font-bold text-[#F06424]">
            View all →
          </Link>
        </div>
        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="skeleton h-72 rounded-3xl" />
            ))}
          </div>
        ) : recommended.length === 0 ? (
          <Card className="p-8 text-center text-sm text-[#76675D]">
            Add pantry items to unlock ranked recommendations.
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {recommended.slice(0, 6).map((recipe) => (
              <RecipeCard key={recipe.id} recipe={recipe} />
            ))}
          </div>
        )}
      </section>

      {useBefore.length > 0 && (
        <section>
          <div className="mb-4">
            <h2 className="text-xl font-extrabold text-[#30231D]">Use before it expires</h2>
            <p className="text-sm text-[#76675D]">
              Boosted by the waste-reduction score in the ranking engine.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {useBefore.slice(0, 3).map((recipe) => (
              <RecipeCard key={`waste-${recipe.id}`} recipe={recipe} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
