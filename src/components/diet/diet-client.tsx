"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client";
import {
  ADDITIONAL_PREFERENCES,
  DIET_TYPES,
  NUTRITION_GOALS,
  SPECIALIZED_DIETS,
  buildDietSummary,
} from "@/lib/diet/rules";
import { RecipeImage } from "@/lib/recipes/RecipeImage";
import { formatPercent, titleCase } from "@/lib/utils";
import type { DietProfile, RankedRecipe } from "@/types";
import {
  ArrowRight,
  CheckCircle2,
  Flame,
  Gauge,
  Leaf,
  RotateCcw,
  Salad,
  Shuffle,
  Sparkles,
  Timer,
  TrendingUp,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";

interface EnrichedRecipe extends RankedRecipe {
  nutrition: {
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
    fiber: number;
    sugar: number;
    estimatedFiberSugar?: boolean;
    source?: string;
  };
  whyDiet: string[];
  usedIngredients: string[];
  missingIngredients: string[];
  partialIngredients: string[];
  substitutions: Array<{ missing: string; suggestions: Array<{ substitute: string; canonicalName: string; effect: string; confidence: number; quantity: number; unit: string }> }>;
  dietSummary: string;
}

const emptyProfile: DietProfile = {
  dietaryTypes: ["none"],
  nutritionGoals: [],
  specialized: [],
  additional: [],
};

const NUTRITION_GOAL_MAX = NUTRITION_GOALS.length;

export function DietClient() {
  const [profile, setProfile] = useState<DietProfile>(emptyProfile);
  const [recipes, setRecipes] = useState<EnrichedRecipe[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [filters, setFilters] = useState({
    sort: "smart",
    mealType: "",
    maxTime: "",
    maxCalories: "",
    minProtein: "",
  });
  const [sort, setSort] = useState("smart");

  const loadRecommendations = useCallback(async (diet: DietProfile, f: { mealType: string; maxTime: string; maxCalories: string; minProtein: string }) => {
    const params = new URLSearchParams();
    if (f.mealType) params.set("mealType", f.mealType);
    if (f.maxTime) params.set("maxTime", f.maxTime);
    if (f.maxCalories) params.set("maxCalories", f.maxCalories);
    if (f.minProtein) params.set("minProtein", f.minProtein);
    if (sort !== "smart") params.set("sort", sort);
    try {
      const data = await api<{
        dietProfile: DietProfile;
        dietSummary: string[];
        recipes: EnrichedRecipe[];
        count: number;
      }>(`/api/diet/recommendations?${params.toString()}`);
      setRecipes(data.recipes);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Failed to load recommendations");
    } finally {
      setLoading(false);
    }
  }, [sort]);

  const loadPrefs = useCallback(async () => {
    try {
      const data = await api<{ preferences: { dietPreferences?: DietProfile } }>("/api/preferences");
      const saved = data.preferences.dietPreferences ?? emptyProfile;
      setProfile(saved);
      await loadRecommendations(saved, filters);
    } catch {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadRecommendations]);

  useEffect(() => {
    void loadPrefs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void loadRecommendations(profile, filters);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sort]);

  function toggleInList(list: string[], id: string): string[] {
    if (id === "none") return ["none"];
    const without = list.filter((x) => x !== id && x !== "none");
    return list.includes(id) ? (without.length ? without : ["none"]) : [...without, id];
  }

  async function saveProfile(next: DietProfile) {
    setProfile(next);
    setSaving(true);
    setMessage("Saving diet preferences…");
    try {
      await api("/api/preferences", {
        method: "POST",
        body: JSON.stringify({ dietPreferences: next }),
      });
      setMessage("Diet preferences saved.");
      await loadRecommendations(next, filters);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  }

  function toggleDietType(id: string) {
    const current = profile.dietaryTypes?.length ? profile.dietaryTypes : ["none"];
    void saveProfile({ ...profile, dietaryTypes: toggleInList(current, id) });
  }

  function toggleGoal(id: string) {
    const current = profile.nutritionGoals ?? [];
    void saveProfile({ ...profile, nutritionGoals: toggleInList(current, id) });
  }

  function toggleSpecialized(id: string) {
    const current = profile.specialized ?? [];
    void saveProfile({ ...profile, specialized: toggleInList(current, id) });
  }

  function toggleAdditional(id: string) {
    const current = profile.additional ?? [];
    void saveProfile({ ...profile, additional: toggleInList(current, id) });
  }

  function resetProfile() {
    void saveProfile(emptyProfile);
  }

  const summary = useMemo(() => buildDietSummary(profile), [profile]);

  const section = (
    title: string,
    icon: ReactNode,
    items: Array<{ id: string; label: string; description: string }>,
    isSelected: (id: string) => boolean,
    onToggle: (id: string) => void,
  ) => (
    <Card>
      <CardHeader className="flex flex-row items-center gap-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-2xl bg-[#FFE1CF] text-[#F06424]">
          {icon}
        </div>
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-2 sm:grid-cols-2">
        {items.map((item) => {
          const selected = isSelected(item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onToggle(item.id)}
              className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-3 text-left transition ${
                selected
                  ? "border-[#F47B43] bg-[#FFF1E6] shadow-sm"
                  : "border-[#EFE3D5] bg-[#FFFCF7] hover:border-[#F47B43]/50 hover:bg-[#FFF8F0]"
              }`}
            >
              <span
                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                  selected ? "border-[#F47B43] bg-[#F47B43] text-white" : "border-[#D8C6B6] bg-ivory"
                }`}
              >
                {selected && <CheckCircle2 className="h-3.5 w-3.5" />}
              </span>
              <span>
                <span className="block text-sm font-semibold text-[#30231D]">{item.label}</span>
                <span className="block text-xs text-[#76675D]">{item.description}</span>
              </span>
            </button>
          );
        })}
      </CardContent>
    </Card>
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 lg:px-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-deep">
            Personalized Diet
          </p>
          <h1 className="mt-1 text-3xl font-semibold text-ink">Your Diet-Based Recommendations</h1>
          <p className="mt-1 text-sm text-muted">
            Select dietary types, nutritional goals, and preferences. Recommendations recalculate instantly.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={resetProfile}>
          <RotateCcw className="h-4 w-4" /> Reset
        </Button>
      </div>

      {message && (
        <div className="rounded-2xl border border-sage-line bg-sage px-4 py-3 text-sm text-sage-ink">
          {message}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {section(
          "General Diet Types",
          <Salad className="h-4 w-4" />,
          DIET_TYPES,
          (id) => (profile.dietaryTypes ?? ["none"]).includes(id),
          toggleDietType,
        )}
        {section(
          "Fitness & Nutrition Goals",
          <TrendingUp className="h-4 w-4" />,
          NUTRITION_GOALS.slice(0, NUTRITION_GOAL_MAX),
          (id) => (profile.nutritionGoals ?? []).includes(id),
          toggleGoal,
        )}
        {section(
          "Specialized Diets",
          <Leaf className="h-4 w-4" />,
          SPECIALIZED_DIETS,
          (id) => (profile.specialized ?? []).includes(id),
          toggleSpecialized,
        )}
        {section(
          "Additional Preferences",
          <Flame className="h-4 w-4" />,
          ADDITIONAL_PREFERENCES,
          (id) => (profile.additional ?? []).includes(id),
          toggleAdditional,
        )}
      </div>

      <Card className="border-sage-line bg-gradient-to-br from-sage to-ivory">
        <CardContent className="flex flex-wrap items-center gap-3 p-5">
          <Sparkles className="h-5 w-5 text-brand-deep" />
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-deep">
              Selected diet
            </p>
            <p className="text-sm font-medium text-ink">
              {summary.length > 0 ? summary.join(" · ") : "No restrictions selected"}
            </p>
            {saving && <p className="text-xs text-muted">Saving…</p>}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Diet filters (live re-rank)</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <select
            className="rounded-2xl border border-line bg-ivory px-3 py-2 text-sm"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          >
            <option value="smart">Smart Match</option>
            <option value="fastest">Fastest</option>
            <option value="fewest_missing">Fewest Missing</option>
            <option value="pantry_use">Pantry Use %</option>
            <option value="waste">Waste Reduction</option>
          </select>
          <select
            className="rounded-2xl border border-line bg-ivory px-3 py-2 text-sm"
            value={filters.mealType}
            onChange={(e) => {
              const mealType = e.target.value;
              setFilters((f) => ({ ...f, mealType }));
              void loadRecommendations(profile, { ...filters, mealType });
            }}
          >
            <option value="">Any meal</option>
            <option value="breakfast">Breakfast</option>
            <option value="lunch">Lunch</option>
            <option value="dinner">Dinner</option>
            <option value="snack">Snack</option>
          </select>
          <Input
            type="number"
            placeholder="Max time (min)"
            value={filters.maxTime}
            onChange={(e) => setFilters((f) => ({ ...f, maxTime: e.target.value }))}
            onBlur={() => void loadRecommendations(profile, filters)}
          />
          <Input
            type="number"
            placeholder="Max calories"
            value={filters.maxCalories}
            onChange={(e) => setFilters((f) => ({ ...f, maxCalories: e.target.value }))}
            onBlur={() => void loadRecommendations(profile, filters)}
          />
          <Input
            type="number"
            placeholder="Min protein (g)"
            value={filters.minProtein}
            onChange={(e) => setFilters((f) => ({ ...f, minProtein: e.target.value }))}
            onBlur={() => void loadRecommendations(profile, filters)}
          />
        </CardContent>
      </Card>

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="skeleton h-64 rounded-2xl" />
          ))}
        </div>
      ) : recipes.length === 0 ? (
        <Card className="p-12 text-center text-sm text-muted">
          No recipes match this diet profile yet. Try relaxing a dietary type, goal, or filter.
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {recipes.map((recipe) => {
            const match = recipe.match;
            const nutrition = recipe.nutrition;
            const why = recipe.whyDiet ?? [];
            const violations = match.dietaryCompliance?.violations ?? [];
            return (
              <Card key={recipe.id} className="overflow-hidden">
                <div className="relative flex items-start justify-between gap-3 border-b border-[#EFE3D5] bg-gradient-to-br from-[#FFF1E6] via-[#FFFCF7] to-[#DDEBDD]/45 p-5">
                  <div className="flex items-start gap-3.5">
                    <RecipeImage
                      recipe={{ id: recipe.id, name: recipe.name, cuisine: recipe.cuisine, image: recipe.image }}
                      alt={recipe.name}
                      loading="lazy"
                      status={recipe.imageStatus}
                      recipeId={recipe.id}
                      compact
                      className="h-16 w-16 shrink-0 rounded-2xl object-cover shadow-sm"
                    />
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="success">
                          {match.category === "ready"
                            ? "Ready to Cook"
                            : match.category === "almost"
                              ? "Almost Ready"
                              : "Needs Shopping"}
                        </Badge>
                        {recipe.dietaryTags.slice(0, 2).map((t) => (
                          <Badge key={t} variant="default">
                            {t}
                          </Badge>
                        ))}
                      </div>
                      <Link href={`/recipes/${recipe.id}`}>
                        <h3 className="mt-1.5 text-lg font-bold text-[#30231D] hover:text-[#F06424]">
                          {recipe.name}
                        </h3>
                      </Link>
                      <p className="mt-0.5 line-clamp-2 text-xs text-[#76675D]">
                        {recipe.description}
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0 rounded-2xl bg-[#FFFCF7] px-3 py-2 text-center ring-1 ring-[#EFE3D5]">
                    <p className="text-xl font-extrabold text-[#F06424]">{Math.round(match.score)}</p>
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-[#76675D]">
                      score
                    </p>
                  </div>
                </div>

                <CardContent className="space-y-3 p-5">
                  {/* Nutrition */}
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                    <span className="inline-flex items-center gap-1 rounded-full bg-sage px-2 py-1 text-sage-ink">
                      <Gauge className="h-3 w-3" /> {nutrition.calories} kcal
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-cream px-2 py-1">
                      P {nutrition.protein}g
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-cream px-2 py-1">
                      C {nutrition.carbs}g
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-cream px-2 py-1">
                      F {nutrition.fat}g
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-cream px-2 py-1">
                      Fiber ~{nutrition.fiber}g
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-cream px-2 py-1">
                      Sug ~{nutrition.sugar}g
                    </span>
                  </div>
                  <p className="text-[10px] italic text-muted-soft">* fiber/sugar estimated</p>

                  {violations.length > 0 && (
                    <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                      <div className="flex items-center gap-1 font-semibold">
                        <XCircle className="h-3.5 w-3.5" /> Dietary violations
                      </div>
                      <ul className="mt-1 list-disc pl-4">
                        {violations.map((v, i) => (
                          <li key={i}>{v.message}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Why this diet match */}
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-soft">
                      Why this recipe matches
                    </p>
                    <ul className="mt-1 space-y-0.5">
                      {why.slice(0, 3).map((w, i) => (
                        <li key={i} className="flex items-start gap-1.5 text-xs text-ink-soft">
                          <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-brand-deep" />
                          {w}
                        </li>
                      ))}
                      {why.length === 0 && (
                        <li className="text-xs italic text-muted-soft">
                          Strong pantry match — no diet-specific boosts needed.
                        </li>
                      )}
                    </ul>
                  </div>

                  {/* Ingredients */}
                  <div className="flex flex-wrap gap-1.5">
                    {recipe.usedIngredients.slice(0, 6).map((i) => (
                      <span key={`u-${i}`} className="rounded-md bg-sage px-2 py-1 text-[11px] text-sage-ink">✓ {titleCase(i)}</span>
                    ))}
                    {recipe.partialIngredients.slice(0, 3).map((i) => (
                      <span key={`p-${i}`} className="rounded-md bg-peach-soft px-2 py-1 text-[11px] text-spice">⚠ {titleCase(i)}</span>
                    ))}
                    {recipe.missingIngredients.slice(0, 4).map((i) => (
                      <span key={`m-${i}`} className="rounded-md bg-rose-50 px-2 py-1 text-[11px] text-rose-700">✕ {titleCase(i)}</span>
                    ))}
                  </div>

                  {/* Substitutions */}
                  {recipe.substitutions.length > 0 && (
                    <div className="rounded-2xl border border-line-soft bg-cream/60 p-3">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-soft">
                        <Shuffle className="h-3.5 w-3.5" /> Substitution suggestions
                      </div>
                      <div className="mt-2 space-y-1.5">
                        {recipe.substitutions.map((s) => (
                          <div key={s.missing} className="text-xs text-muted">
                            <span className="font-medium text-ink">{titleCase(s.missing)}</span>
                            {s.suggestions.map((sug, i) => (
                              <span key={i} className="ml-1 block text-muted">
                                → {titleCase(sug.substitute)} ({Math.round(sug.confidence * 100)}%) — {sug.effect}
                              </span>
                            ))}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Footer */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-soft pt-3">
                    <div className="flex items-center gap-2 text-xs text-muted">
                      <Timer className="h-3.5 w-3.5" /> {recipe.totalTime} min · {recipe.servings} servings · {formatPercent(match.ingredientCoverage)} match
                    </div>
                    <Link href={`/recipes/${recipe.id}`}>
                      <Button size="sm" variant="ghost">
                        Details <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    </Link>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
