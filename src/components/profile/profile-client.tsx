"use client";

import { ChefPipMascot } from "@/components/mascot/chef-pot-mascot";
import { ChefPipOnboarding } from "@/components/onboarding/chef-pip-onboarding";
import { SavedRecipeCard, type SavedRecipe } from "@/components/favorites/saved-recipe-card";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingAnimation } from "@/components/shared/motion";
import { PageHeader, PageLayout } from "@/components/shared/page-layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { api } from "@/lib/client";
import {
  ADDITIONAL_PREFERENCES,
  DIET_TYPES,
  NUTRITION_GOALS,
  SPECIALIZED_DIETS,
  normalizeProfile,
  toggleDietSelection,
} from "@/lib/diet/rules";
import { cn } from "@/lib/utils";
import { DEFAULT_SCORE_WEIGHTS, type DietProfile, type ScoreWeights } from "@/types";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Activity, BookHeart, Brain, CalendarDays, CheckCircle2, Refrigerator, Save, Salad, Sparkles, UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";

const CUISINES = ["indian", "italian", "mexican", "american", "asian", "mediterranean"];
const EQUIPMENT = ["stove", "oven", "microwave", "air fryer", "blender", "pressure cooker"];

interface Prefs {
  diet: string;
  cuisinePreferences: string[];
  cookingSkill: string;
  maxCookingTime: number;
  preferredMeal: string;
  allergies: string[];
  dislikedIngredients: string[];
  equipment: string[];
  scoreWeights: ScoreWeights;
  dietPreferences: DietProfile;
}

const DEFAULT_PREFS: Prefs = {
  diet: "no_preference",
  cuisinePreferences: [],
  cookingSkill: "beginner",
  maxCookingTime: 45,
  preferredMeal: "any",
  allergies: [],
  dislikedIngredients: [],
  equipment: ["stove", "oven", "microwave"],
  scoreWeights: DEFAULT_SCORE_WEIGHTS,
  dietPreferences: normalizeProfile(null),
};

function splitList(text: string): string[] {
  return text
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function toggleInList(list: string[], item: string): string[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

/** Pressable pill used for every multi-select in the profile. */
function ChipToggle({
  active,
  onClick,
  title,
  children,
}: {
  active: boolean;
  onClick: () => void;
  title?: string;
  children: ReactNode;
}) {
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.94 }}
      aria-pressed={active}
      title={title}
      onClick={onClick}
      className={cn(
        "inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors",
        active ? "bg-brand text-ivory shadow-sm" : "border border-line-strong bg-ivory text-ink hover:bg-peach/45",
      )}
    >
      {active && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
      {children}
    </motion.button>
  );
}

function StatTile({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-line bg-cream px-4 py-3 text-center">
      <p className="text-2xl font-extrabold text-ink">{value}</p>
      <p className="text-[11px] font-semibold tracking-wide text-muted uppercase">{label}</p>
    </div>
  );
}

export function ProfileClient() {
  const reduce = useReducedMotion();
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
  const [allergyText, setAllergyText] = useState("");
  const [dislikeText, setDislikeText] = useState("");
  const [favorites, setFavorites] = useState<SavedRecipe[]>([]);
  const [pantryCount, setPantryCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [prefRes, favRes, pantryRes] = await Promise.all([
          api<{ preferences: Partial<Prefs> & { dietPreferences?: DietProfile | null } }>("/api/preferences"),
          api<{ favorites: SavedRecipe[] }>("/api/favorites"),
          api<{ items: unknown[] }>("/api/ingredients"),
        ]);
        if (cancelled) return;
        const p = prefRes.preferences;
        const loaded: Prefs = {
          diet: p.diet ?? DEFAULT_PREFS.diet,
          cuisinePreferences: p.cuisinePreferences ?? [],
          cookingSkill: p.cookingSkill ?? DEFAULT_PREFS.cookingSkill,
          maxCookingTime: p.maxCookingTime ?? DEFAULT_PREFS.maxCookingTime,
          preferredMeal: p.preferredMeal ?? DEFAULT_PREFS.preferredMeal,
          allergies: p.allergies ?? [],
          dislikedIngredients: p.dislikedIngredients ?? [],
          equipment: p.equipment ?? DEFAULT_PREFS.equipment,
          scoreWeights: p.scoreWeights ?? DEFAULT_SCORE_WEIGHTS,
          dietPreferences: normalizeProfile(p.dietPreferences ?? null),
        };
        setPrefs(loaded);
        setAllergyText(loaded.allergies.join(", "));
        setDislikeText(loaded.dislikedIngredients.join(", "));
        setFavorites(favRes.favorites);
        setPantryCount(pantryRes.items.length);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Couldn't load your profile.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!saved) return;
    const timer = window.setTimeout(() => setSaved(false), 3000);
    return () => window.clearTimeout(timer);
  }, [saved]);

  function updateDiet(field: keyof Omit<DietProfile, never>, id: string) {
    setPrefs((p) => {
      const current = p.dietPreferences;
      const next =
        field === "dietaryTypes"
          ? toggleDietSelection(current.dietaryTypes, id)
          : toggleInList(current[field], id);
      return { ...p, dietPreferences: { ...current, [field]: next } };
    });
  }

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api("/api/preferences", {
        method: "POST",
        body: JSON.stringify({
          diet: prefs.diet,
          cuisinePreferences: prefs.cuisinePreferences,
          cookingSkill: prefs.cookingSkill,
          maxCookingTime: Number(prefs.maxCookingTime),
          preferredMeal: prefs.preferredMeal,
          allergies: splitList(allergyText),
          dislikedIngredients: splitList(dislikeText),
          equipment: prefs.equipment,
          scoreWeights: prefs.scoreWeights,
          dietPreferences: prefs.dietPreferences,
        }),
      });
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save your preferences.");
    } finally {
      setSaving(false);
    }
  }

  async function removeFavorite(recipe: SavedRecipe) {
    setFavorites((prev) => prev.filter((f) => f.id !== recipe.id));
    try {
      await api("/api/favorites", { method: "POST", body: JSON.stringify({ recipeId: recipe.id, action: "unfavorite" }) });
    } catch {
      setError("Couldn't remove that favorite. Please try again.");
    }
  }

  if (loading) {
    return (
      <PageLayout size="narrow">
        <LoadingAnimation label="Setting the table…" className="py-16" />
      </PageLayout>
    );
  }

  const selectedDietCount =
    prefs.dietPreferences.dietaryTypes.filter((t) => t !== "none").length +
    prefs.dietPreferences.nutritionGoals.length +
    prefs.dietPreferences.specialized.length +
    prefs.dietPreferences.additional.length;

  const dietSections: Array<{
    title: string;
    items: Array<{ id: string; label: string; description: string }>;
    field: "dietaryTypes" | "nutritionGoals" | "specialized" | "additional";
  }> = [
    { title: "General diet types", items: DIET_TYPES, field: "dietaryTypes" },
    { title: "Fitness & nutrition goals", items: NUTRITION_GOALS, field: "nutritionGoals" },
    { title: "Specialized diets", items: SPECIALIZED_DIETS, field: "specialized" },
    { title: "Additional preferences", items: ADDITIONAL_PREFERENCES, field: "additional" },
  ];

  return (
    <PageLayout size="narrow">
      <PageHeader
        eyebrow="Chef Profile & Settings"
        title="Your kitchen identity"
        description="Your diet, allergies, equipment and favorites shape every recommendation SmartKitchen makes."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="warm" onClick={() => setWizardOpen(true)}>
              <Sparkles className="h-4 w-4 text-brand-deep" aria-hidden="true" /> Personalize My Kitchen
            </Button>
            <Link href="/nutrition">
              <Button variant="outline">
                <Activity className="h-4 w-4 text-brand-deep" aria-hidden="true" /> Nutrition Blueprint
              </Button>
            </Link>
            <Link href="/meal-plan">
              <Button variant="outline">
                <CalendarDays className="h-4 w-4 text-brand-deep" aria-hidden="true" /> Weekly Plan
              </Button>
            </Link>
            <Link href="/intelligence">
              <Button variant="outline">
                <Brain className="h-4 w-4 text-brand-deep" aria-hidden="true" /> Food Intelligence
              </Button>
            </Link>
            <Link href="/recipes">
              <Button variant="outline">
                <UtensilsCrossed className="h-4 w-4 text-brand-deep" aria-hidden="true" /> Explore
              </Button>
            </Link>
          </div>
        }
      />

      {error && (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      <Card>
        <CardContent className="grid gap-6 p-6 sm:grid-cols-[auto_1fr] sm:items-center">
          <ChefPipMascot
            size="md"
            mood="happy"
            bubblePosition="top"
            message={`Hi, Chef! ${favorites.length} saved recipe${favorites.length === 1 ? "" : "s"} and ${pantryCount} pantry item${pantryCount === 1 ? "" : "s"} so far.`}
          />
          <div className="grid grid-cols-3 gap-3">
            <StatTile label="Saved" value={favorites.length} />
            <StatTile label="Pantry" value={pantryCount} />
            <StatTile label="Diet rules" value={selectedDietCount} />
          </div>
        </CardContent>
      </Card>

      <section aria-labelledby="saved-heading" className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 id="saved-heading" className="flex items-center gap-2 text-xl font-extrabold text-ink">
            <BookHeart className="h-5 w-5 text-brand-deep" aria-hidden="true" /> Saved recipes
          </h2>
          <Link href="/favorites" className="text-xs font-bold text-brand-deep">
            Open favorites →
          </Link>
        </div>
        {favorites.length === 0 ? (
          <EmptyState
            kind="favorites"
            title="Your cookbook is waiting"
            description="Save recipes you love and they'll appear here."
            actions={
              <Link href="/recipes">
                <Button size="sm">Find a recipe</Button>
              </Link>
            }
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <AnimatePresence initial={false}>
              {favorites.slice(0, 4).map((recipe) => (
                <SavedRecipeCard key={recipe.id} recipe={recipe} onRemove={removeFavorite} />
              ))}
            </AnimatePresence>
          </div>
        )}
      </section>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2">
            <Salad className="h-5 w-5 text-brand-deep" aria-hidden="true" /> Diet-based preferences
          </CardTitle>
          <Link href="/diet" className="text-xs font-bold text-brand-deep">
            Full diet profile →
          </Link>
        </CardHeader>
        <CardContent className="space-y-5">
          {dietSections.map((section) => (
            <div key={section.field}>
              <p className="mb-2 text-xs font-bold tracking-wide text-muted-soft uppercase">{section.title}</p>
              <div className="flex flex-wrap gap-2">
                {section.items.map((item) => {
                  const selected = prefs.dietPreferences[section.field].includes(item.id);
                  return (
                    <ChipToggle
                      key={item.id}
                      active={selected}
                      title={item.description}
                      onClick={() => updateDiet(section.field, item.id)}
                    >
                      {item.label}
                    </ChipToggle>
                  );
                })}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <form onSubmit={save} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Cooking basics</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="pref-diet">Diet (legacy single choice)</Label>
              <Select
                id="pref-diet"
                value={prefs.diet}
                onChange={(e) => setPrefs((p) => ({ ...p, diet: e.target.value }))}
              >
                <option value="no_preference">No preference</option>
                <option value="vegetarian">Vegetarian</option>
                <option value="vegan">Vegan</option>
                <option value="eggetarian">Eggetarian</option>
                <option value="non_vegetarian">Non-vegetarian</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="pref-skill">Cooking skill</Label>
              <Select
                id="pref-skill"
                value={prefs.cookingSkill}
                onChange={(e) => setPrefs((p) => ({ ...p, cookingSkill: e.target.value }))}
              >
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="pref-meal">Preferred meal</Label>
              <Select
                id="pref-meal"
                value={prefs.preferredMeal}
                onChange={(e) => setPrefs((p) => ({ ...p, preferredMeal: e.target.value }))}
              >
                <option value="any">Any</option>
                <option value="breakfast">Breakfast</option>
                <option value="lunch">Lunch</option>
                <option value="dinner">Dinner</option>
                <option value="snack">Snack</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="pref-time">Max cooking time (min)</Label>
              <Input
                id="pref-time"
                type="number"
                min={5}
                value={prefs.maxCookingTime}
                onChange={(e) => setPrefs((p) => ({ ...p, maxCookingTime: Number(e.target.value) }))}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Favourite cuisines</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {CUISINES.map((c) => (
              <ChipToggle
                key={c}
                active={prefs.cuisinePreferences.includes(c)}
                onClick={() => setPrefs((p) => ({ ...p, cuisinePreferences: toggleInList(p.cuisinePreferences, c) }))}
              >
                <span className="capitalize">{c}</span>
              </ChipToggle>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Equipment in my kitchen</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {EQUIPMENT.map((c) => (
              <ChipToggle
                key={c}
                active={prefs.equipment.includes(c)}
                onClick={() => setPrefs((p) => ({ ...p, equipment: toggleInList(p.equipment, c) }))}
              >
                <span className="capitalize">{c}</span>
              </ChipToggle>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Allergies &amp; dislikes</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="pref-allergies">Allergies (comma separated)</Label>
              <Input
                id="pref-allergies"
                value={allergyText}
                onChange={(e) => setAllergyText(e.target.value)}
                placeholder="peanut, shellfish"
              />
              <p className="mt-1.5 text-xs text-muted">Allergens are excluded from every recipe, including AI-generated ones.</p>
            </div>
            <div>
              <Label htmlFor="pref-dislikes">Disliked ingredients</Label>
              <Input
                id="pref-dislikes"
                value={dislikeText}
                onChange={(e) => setDislikeText(e.target.value)}
                placeholder="cilantro, mushroom"
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Ranking weights (advanced)</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            {(Object.keys(DEFAULT_SCORE_WEIGHTS) as Array<keyof ScoreWeights>).map((key) => (
              <div key={key}>
                <Label htmlFor={`weight-${key}`}>{key.replace(/([A-Z])/g, " $1")}</Label>
                <Input
                  id={`weight-${key}`}
                  type="number"
                  step="0.01"
                  min={0}
                  max={1}
                  value={prefs.scoreWeights[key]}
                  onChange={(e) =>
                    setPrefs((p) => ({
                      ...p,
                      scoreWeights: { ...p.scoreWeights, [key]: Number(e.target.value) },
                    }))
                  }
                />
              </div>
            ))}
          </CardContent>
        </Card>

        <div className="flex flex-wrap items-center gap-4">
          <Button type="submit" size="lg" disabled={saving}>
            <Save className="h-4 w-4" aria-hidden="true" /> {saving ? "Saving…" : "Save preferences"}
          </Button>
          <AnimatePresence>
            {saved && (
              <motion.span
                key="saved"
                role="status"
                initial={reduce ? false : { opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0 }}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-sage-ink"
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Saved. Recommendations updated.
              </motion.span>
            )}
          </AnimatePresence>
          <Link href="/pantry" className="ml-auto inline-flex items-center gap-1.5 text-xs font-bold text-brand-deep">
            <Refrigerator className="h-3.5 w-3.5" aria-hidden="true" /> Go to my pantry
          </Link>
        </div>
      </form>
      <ChefPipOnboarding
        forceOpen={wizardOpen}
        onClose={() => setWizardOpen(false)}
        onCompleted={() => window.location.reload()}
      />
    </PageLayout>
  );
}
