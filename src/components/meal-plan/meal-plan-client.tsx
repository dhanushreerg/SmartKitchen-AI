"use client";

import { ChefPipMascot } from "@/components/mascot/chef-pot-mascot";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingAnimation } from "@/components/shared/motion";
import { PageHeader, PageLayout } from "@/components/shared/page-layout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/client";
import { DAYS_OF_WEEK } from "@/lib/meal-plan/planner";
import { RecipeImage } from "@/lib/recipes/RecipeImage";
import { titleCase } from "@/lib/utils";
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  Flame,
  RefreshCw,
  ShoppingCart,
  Sparkles,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

interface PlanItem {
  id: number;
  dayOfWeek: string;
  dayIndex: number;
  mealSlot: string;
  recipeId: number | null;
  servings: number;
  completed: boolean;
  recipeSnapshot: {
    name: string;
    description: string;
    cuisine: string;
    region?: string | null;
    totalTime: number;
    difficulty: string;
    servings: number;
    image: string | null;
    dietaryTags: string[];
    nutrition: {
      calories: number;
      protein: number;
      carbs: number;
      fat: number;
      fiber: number;
      sugar: number;
    };
    ingredients: Array<{ name: string; canonicalName: string; quantity: number; unit: string; optional?: boolean }>;
    instructions: string[];
  };
}

interface MealPlanData {
  id: number;
  title: string;
  startDate: string;
  endDate: string;
  householdSize: number;
  dailyCalorieTarget: number;
  status: string;
  summary?: {
    shoppingList?: Array<{
      name: string;
      canonicalName: string;
      quantity: number;
      unit: string;
      category: string;
      inPantry: boolean;
      estimatedCostInr?: number | null;
    }>;
    reuseSuggestions?: string[];
    estimatedWeeklyCostInr?: number | null;
    costNote?: string;
  } | null;
  items: PlanItem[];
}

export function MealPlanClient() {
  const [plan, setPlan] = useState<MealPlanData | null>(null);
  const [selectedDay, setSelectedDay] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [swappingId, setSwappingId] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api<{ activePlan: MealPlanData | null }>("/api/meal-plans");
      setPlan(res.activePlan);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load meal plan");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function generateNewPlan() {
    setGenerating(true);
    setError(null);
    setToast(null);
    try {
      const res = await api<{ plan: MealPlanData }>("/api/meal-plans/generate", {
        method: "POST",
        body: JSON.stringify({}),
      });
      setPlan(res.plan);
      setSelectedDay(0);
      setToast("Fresh 7-day personalized menu created using your preferences & pantry!");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not generate weekly menu");
    } finally {
      setGenerating(false);
    }
  }

  async function swapMeal(itemId: number) {
    if (!plan) return;
    setSwappingId(itemId);
    setError(null);
    try {
      const res = await api<{ item: PlanItem }>(`/api/meal-plans/${plan.id}/swap`, {
        method: "POST",
        body: JSON.stringify({ itemId }),
      });
      setPlan((prev) =>
        prev
          ? { ...prev, items: prev.items.map((it) => (it.id === itemId ? res.item : it)) }
          : prev,
      );
      setToast(`Swapped to ${res.item.recipeSnapshot.name}!`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Swap failed");
    } finally {
      setSwappingId(null);
    }
  }

  async function toggleCompleted(item: PlanItem) {
    if (!plan) return;
    const next = !item.completed;
    setPlan((prev) =>
      prev
        ? { ...prev, items: prev.items.map((it) => (it.id === item.id ? { ...it, completed: next } : it)) }
        : prev,
    );
    await api(`/api/meal-plans/${plan.id}`, {
      method: "PATCH",
      body: JSON.stringify({ itemId: item.id, completed: next }),
    });
  }

  async function pushMissingToShoppingList() {
    const missing = (plan?.summary?.shoppingList ?? []).filter((i) => !i.inPantry);
    if (missing.length === 0) {
      setToast("Everything for this week is already stocked in your pantry!");
      return;
    }
    await api("/api/shopping-list", {
      method: "POST",
      body: JSON.stringify({
        items: missing.map((m) => ({ name: m.name, quantity: m.quantity, unit: m.unit })),
      }),
    });
    setToast(`Added ${missing.length} weekly missing items to your Shopping List!`);
  }

  const dayItems = useMemo(
    () => (plan?.items ?? []).filter((it) => it.dayIndex === selectedDay),
    [plan, selectedDay],
  );

  const dayTotals = useMemo(() => {
    return dayItems.reduce(
      (acc, it) => ({
        calories: acc.calories + (it.recipeSnapshot.nutrition?.calories ?? 0),
        protein: acc.protein + (it.recipeSnapshot.nutrition?.protein ?? 0),
        carbs: acc.carbs + (it.recipeSnapshot.nutrition?.carbs ?? 0),
        fat: acc.fat + (it.recipeSnapshot.nutrition?.fat ?? 0),
        fiber: acc.fiber + (it.recipeSnapshot.nutrition?.fiber ?? 0),
      }),
      { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 },
    );
  }, [dayItems]);

  return (
    <PageLayout>
      <PageHeader
        eyebrow="Weekly Meal Planner"
        title="Your Personalized 7-Day Menu"
        description="Monday–Sunday Breakfast, Lunch, Evening Snack & Dinner tailored to your diet, allergies, regional cuisine preferences, macros, and pantry stock."
        actions={
          <>
            <Link href="/nutrition">
              <Button variant="outline">
                <Flame className="h-4 w-4 text-brand-deep" /> Nutrition Blueprint
              </Button>
            </Link>
            <Button onClick={() => void generateNewPlan()} disabled={generating}>
              <Sparkles className="h-4 w-4" />
              {generating ? "Planning Week…" : plan ? "Regenerate 7-Day Plan" : "Generate 7-Day Plan"}
            </Button>
          </>
        }
      />

      {toast && (
        <div className="flex items-center gap-2 rounded-2xl border border-sage-line bg-sage px-4 py-3 text-sm font-semibold text-sage-ink">
          <CheckCircle2 className="h-4 w-4" /> {toast}
        </div>
      )}
      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {loading || generating ? (
        <LoadingAnimation
          label={generating ? "Chef Pip is designing your 7-day menu…" : "Loading your weekly menu…"}
          className="py-16"
        />
      ) : !plan ? (
        <EmptyState
          kind="recipe"
          title="No weekly meal plan yet"
          description="Let Chef Pip build a complete Monday–Sunday schedule with daily macros, pantry-first picks, and a smart shopping list."
          illustration={
            <ChefPipMascot
              size="md"
              mood="wave"
              interactive={false}
              message="Ready for a stress-free week? Tap Generate 7-Day Plan!"
            />
          }
          actions={
            <Button size="lg" onClick={() => void generateNewPlan()}>
              <CalendarDays className="h-4 w-4" /> Plan My Entire Week
            </Button>
          }
        />
      ) : (
        <div className="space-y-6">
          {/* Plan Summary Banner */}
          <Card className="border-peach-border bg-peach-soft/60">
            <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
              <div>
                <h2 className="text-lg font-extrabold text-ink">{plan.title}</h2>
                <div className="mt-1 flex flex-wrap items-center gap-3 text-xs font-semibold text-muted">
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3.5 w-3.5 text-brand-deep" /> Household: {plan.householdSize}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Flame className="h-3.5 w-3.5 text-brand-deep" /> Daily Target: {plan.dailyCalorieTarget} kcal
                  </span>
                  <span>
                    Completed: {plan.items.filter((i) => i.completed).length} / {plan.items.length} meals
                  </span>
                  {plan.summary?.estimatedWeeklyCostInr != null && (
                    <Badge variant="success">Est. ₹{plan.summary.estimatedWeeklyCostInr} / week</Badge>
                  )}
                </div>
              </div>
              <Button variant="secondary" onClick={() => void pushMissingToShoppingList()}>
                <ShoppingCart className="h-4 w-4" /> Add Missing Weekly Groceries
              </Button>
            </CardContent>
          </Card>

          {/* Day Selector Pills */}
          <div className="flex gap-2 overflow-x-auto pb-1">
            {DAYS_OF_WEEK.map((day, idx) => {
              const active = selectedDay === idx;
              const doneInDay = plan.items.filter((i) => i.dayIndex === idx && i.completed).length;
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => setSelectedDay(idx)}
                  className={`flex shrink-0 cursor-pointer items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-bold capitalize transition ${
                    active
                      ? "bg-brand text-white shadow-md"
                      : "border border-line bg-ivory text-ink-soft hover:bg-peach/40"
                  }`}
                >
                  {day.slice(0, 3)}
                  {doneInDay > 0 && (
                    <span className="rounded-full bg-white/25 px-1.5 text-[10px]">
                      {doneInDay}/4
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Daily Macro Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[
              { label: `${titleCase(DAYS_OF_WEEK[selectedDay])} Calories`, value: `${Math.round(dayTotals.calories)} kcal` },
              { label: "Protein", value: `${Math.round(dayTotals.protein)} g` },
              { label: "Carbs", value: `${Math.round(dayTotals.carbs)} g` },
              { label: "Fat", value: `${Math.round(dayTotals.fat)} g` },
              { label: "Fiber (est.)", value: `~${Math.round(dayTotals.fiber)} g` },
            ].map((stat) => (
              <Card key={stat.label}>
                <CardContent className="p-4 text-center">
                  <p className="text-xl font-extrabold text-ink">{stat.value}</p>
                  <p className="text-[11px] font-semibold text-muted">{stat.label}</p>
                </CardContent>
              </Card>
            ))}
          </div>

          {/* Meals for Selected Day */}
          <div className="grid gap-4 md:grid-cols-2">
            {dayItems.map((item) => {
              const snap = item.recipeSnapshot;
              return (
                <Card
                  key={item.id}
                  className={`overflow-hidden transition ${
                    item.completed ? "border-sage-line bg-sage/20" : ""
                  }`}
                >
                  <div className="flex gap-4 p-4">
                    <div className="h-24 w-24 shrink-0 overflow-hidden rounded-2xl bg-peach/30">
                      <RecipeImage
                        recipe={{
                          id: item.recipeId,
                          name: snap.name,
                          cuisine: snap.cuisine,
                          image: snap.image,
                        }}
                        alt={snap.name}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="warning" className="capitalize">
                          {item.mealSlot === "snack" ? "Evening Snack" : item.mealSlot}
                        </Badge>
                        {snap.region && <Badge variant="success">{titleCase(snap.region)}</Badge>}
                        <span className="ml-auto inline-flex items-center gap-1 text-xs text-muted">
                          <Clock className="h-3.5 w-3.5 text-brand-deep" /> {snap.totalTime}m
                        </span>
                      </div>

                      {item.recipeId ? (
                        <Link href={`/recipes/${item.recipeId}`}>
                          <h3 className="mt-1.5 text-base font-extrabold text-ink hover:text-brand-deep">
                            {snap.name}
                          </h3>
                        </Link>
                      ) : (
                        <h3 className="mt-1.5 text-base font-extrabold text-ink">{snap.name}</h3>
                      )}

                      <p className="mt-1 text-xs font-semibold text-muted">
                        {snap.nutrition.calories} kcal · P {snap.nutrition.protein}g · C{" "}
                        {snap.nutrition.carbs}g · F {snap.nutrition.fat}g
                      </p>

                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant={item.completed ? "sage" : "outline"}
                          onClick={() => void toggleCompleted(item)}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {item.completed ? "Cooked" : "Mark Cooked"}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={swappingId === item.id}
                          onClick={() => void swapMeal(item.id)}
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${swappingId === item.id ? "animate-spin" : ""}`}
                          />
                          {swappingId === item.id ? "Swapping…" : "Swap Meal"}
                        </Button>
                      </div>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>

          {/* Ingredient Reuse + Weekly Shopping List */}
          <div className="grid gap-6 lg:grid-cols-2">
            {plan.summary?.reuseSuggestions && plan.summary.reuseSuggestions.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Zero-Waste Ingredient Reuse Tips</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-sm text-ink-soft">
                  {plan.summary.reuseSuggestions.map((tip) => (
                    <div
                      key={tip}
                      className="rounded-2xl border border-sage-line bg-sage/35 px-3.5 py-2.5 text-xs font-medium text-sage-ink"
                    >
                      🌿 {tip}
                    </div>
                  ))}
                  {plan.summary.costNote && (
                    <p className="pt-2 text-xs text-muted">{plan.summary.costNote}</p>
                  )}
                </CardContent>
              </Card>
            )}

            {plan.summary?.shoppingList && plan.summary.shoppingList.length > 0 && (
              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <CardTitle className="text-base">
                    Weekly Shopping List ({plan.summary.shoppingList.filter((i) => !i.inPantry).length} to buy)
                  </CardTitle>
                  <Link href="/shopping-list" className="text-xs font-bold text-brand-deep">
                    Open Full List →
                  </Link>
                </CardHeader>
                <CardContent className="max-h-72 space-y-1.5 overflow-y-auto">
                  {plan.summary.shoppingList.slice(0, 24).map((ing) => (
                    <div
                      key={ing.canonicalName}
                      className="flex items-center justify-between rounded-xl border border-line bg-cream px-3 py-2 text-xs"
                    >
                      <span className={ing.inPantry ? "text-muted line-through" : "font-bold text-ink"}>
                        {titleCase(ing.name)}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-muted">
                          {ing.quantity} {ing.unit}
                        </span>
                        <Badge variant={ing.inPantry ? "success" : "warning"}>
                          {ing.inPantry ? "In Pantry" : "Buy"}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      )}
    </PageLayout>
  );
}
