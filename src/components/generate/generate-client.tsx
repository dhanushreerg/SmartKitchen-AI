"use client";

import { ChefPipMascot } from "@/components/mascot/chef-pot-mascot";
import { EmptyState } from "@/components/shared/empty-state";
import { FloatingFood } from "@/components/shared/food-illustrations";
import { LoadingAnimation } from "@/components/shared/motion";
import { PageHeader, PageLayout } from "@/components/shared/page-layout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/client";
import { RecipeImage } from "@/lib/recipes/RecipeImage";
import { estimateRecipeNutrition } from "@/lib/diet/nutrition";
import { DIET_TYPES, buildDietSummary, normalizeProfile, toggleDietSelection } from "@/lib/diet/rules";
import { ingredientEmoji } from "@/lib/ingredients/emoji";
import { cn, titleCase } from "@/lib/utils";
import type { DietProfile, GeneratedRecipe } from "@/types";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, CheckCircle2, Clock, Flame, Info, RefreshCw, Refrigerator, ShoppingCart, Sparkles, Users, Wand2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

interface PantryItem {
  id: number;
  name: string;
  canonicalName: string;
  quantity: number;
  unit: string;
}

interface GenerateResponse {
  recipe: GeneratedRecipe;
  recipeId: number | null;
  imageStatus?: "pending" | "processing" | "completed" | "failed";
  validation?: { passed: boolean; violations: string[]; dietConstraints: string[] };
  nutrition?: {
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
    fiber: number;
    sugar: number;
    estimatedFiberSugar?: boolean;
  };
  saved?: boolean;
}

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export function GenerateClient() {
  const reduce = useReducedMotion();
  const [pantry, setPantry] = useState<PantryItem[]>([]);
  const [profile, setProfile] = useState<DietProfile>(normalizeProfile(null));
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [result, setResult] = useState<GenerateResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [ing, prefs] = await Promise.all([
          api<{ items: PantryItem[] }>("/api/ingredients"),
          api<{ preferences: { dietPreferences?: DietProfile | null } }>("/api/preferences"),
        ]);
        if (cancelled) return;
        setPantry(ing.items);
        setProfile(normalizeProfile(prefs.preferences.dietPreferences ?? null));
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Couldn't load your kitchen data.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 3000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  async function changeDietType(id: string) {
    const previous = profile;
    const next = { ...profile, dietaryTypes: toggleDietSelection(profile.dietaryTypes, id) };
    setProfile(next);
    try {
      await api("/api/preferences", { method: "POST", body: JSON.stringify({ dietPreferences: next }) });
      setNotice("Dietary preference updated. Your next recipe will follow it.");
    } catch {
      setProfile(previous);
      setError("Couldn't save that diet change. Please try again.");
    }
  }

  async function generate() {
    setGenerating(true);
    setError(null);
    setResult(null);
    try {
      const data = await api<GenerateResponse>("/api/recipes/generate", {
        method: "POST",
        body: JSON.stringify({ save: true }),
      });
      setResult(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Recipe generation failed. Please try again.");
    } finally {
      setGenerating(false);
    }
  }

  async function addMissingToShopping() {
    if (!result) return;
    const missing = result.recipe.ingredients
      .filter((i) => !i.available && !i.optional)
      .map((i) => ({ name: i.name, quantity: i.quantity, unit: i.unit, recipeId: result.recipeId ?? undefined }));
    if (missing.length === 0) {
      setNotice("Nothing missing. You already have everything for this recipe.");
      return;
    }
    try {
      await api("/api/shopping-list", { method: "POST", body: JSON.stringify({ items: missing }) });
      setNotice(`${missing.length} item${missing.length === 1 ? "" : "s"} added to your shopping list.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't update your shopping list.");
    }
  }

  const summary = buildDietSummary(profile);

  return (
    <PageLayout>
      <PageHeader
        eyebrow="Recipe Generation"
        title="Create something with what you have"
        description="SmartKitchen AI builds a brand-new recipe from your pantry while honoring every diet rule and allergy you've set."
        actions={
          <Link href="/pantry">
            <Button variant="outline">
              <Refrigerator className="h-4 w-4 text-brand-deep" aria-hidden="true" /> Manage pantry
            </Button>
          </Link>
        }
      />

      {error && (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}
      <AnimatePresence>
        {notice && (
          <motion.div
            key={notice}
            role="status"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="flex items-center gap-2 rounded-2xl border border-sage-line bg-sage px-4 py-3 text-sm font-semibold text-sage-ink"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" /> {notice}
          </motion.div>
        )}
      </AnimatePresence>

      <div className="grid gap-6 lg:grid-cols-[0.95fr_1.05fr]">
        <div className="space-y-6">
          <div className="relative overflow-hidden rounded-[2rem] border border-peach-border bg-ivory p-6 shadow-sm">
            <FloatingFood />
            <div className="relative z-10 flex flex-col items-center gap-4 text-center">
              <ChefPipMascot
                size="lg"
                mood={generating ? "simmer" : "wave"}
                bubblePosition="top"
                interactive={false}
                message={
                  generating
                    ? "Simmering a brand-new recipe from your pantry…"
                    : pantry.length > 0
                      ? `I can cook with ${pantry.length} ingredient${pantry.length === 1 ? "" : "s"} you have. Ready when you are!`
                      : "Add a few ingredients first, then I'll invent a recipe for you!"
                }
              />
            </div>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Ingredients I can use</CardTitle>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="skeleton h-20 rounded-2xl" />
              ) : pantry.length === 0 ? (
                <EmptyState
                  kind="pantry"
                  title="No ingredients yet"
                  description="Recipes are generated from your pantry, so add a few things first."
                  actions={
                    <Link href="/pantry">
                      <Button size="sm">
                        <Refrigerator className="h-4 w-4" aria-hidden="true" /> Add ingredients
                      </Button>
                    </Link>
                  }
                />
              ) : (
                <div className="flex flex-wrap gap-2">
                  {pantry.map((item, idx) => (
                    <motion.span
                      key={item.id}
                      layout
                      initial={reduce ? false : { opacity: 0, scale: 0.9 }}
                      animate={
                        generating && !reduce
                          ? { opacity: 1, scale: 1, y: [0, -4, 0] }
                          : { opacity: 1, scale: 1, y: 0 }
                      }
                      transition={
                        generating && !reduce
                          ? { duration: 1.8, delay: idx * 0.12, repeat: Infinity, ease: "easeInOut" }
                          : { duration: 0.25 }
                      }
                      className="inline-flex items-center gap-1.5 rounded-2xl border border-line bg-cream px-3 py-1.5 text-xs font-semibold text-ink"
                    >
                      <span aria-hidden="true">{ingredientEmoji(item.canonicalName)}</span>
                      {titleCase(item.name)}
                    </motion.span>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Dietary rules for this recipe</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {DIET_TYPES.map((type) => {
                  const active = profile.dietaryTypes.includes(type.id);
                  return (
                    <motion.button
                      key={type.id}
                      type="button"
                      layout
                      whileTap={{ scale: 0.94 }}
                      aria-pressed={active}
                      onClick={() => void changeDietType(type.id)}
                      className={cn(
                        "inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors",
                        active ? "bg-brand text-ivory shadow-sm" : "border border-line-strong bg-ivory text-ink hover:bg-peach/45",
                      )}
                    >
                      {active && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                      {type.label}
                    </motion.button>
                  );
                })}
              </div>
              <AnimatePresence mode="wait" initial={false}>
                <motion.p
                  key={summary.join("|") || "none"}
                  initial={reduce ? false : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2, ease: EASE }}
                  className="text-xs text-muted"
                >
                  Active rules: <strong className="text-ink">{summary.length ? summary.join(" · ") : "No restrictions"}</strong>
                </motion.p>
              </AnimatePresence>
              <Link href="/diet" className="inline-flex items-center gap-1 text-xs font-bold text-brand-deep">
                Fine-tune goals & allergies <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            </CardContent>
          </Card>

          <Button size="lg" className="w-full" onClick={() => void generate()} disabled={generating || loading || pantry.length === 0}>
            <Wand2 className="h-5 w-5" aria-hidden="true" />
            {generating ? "Chef Pip is cooking…" : result ? "Generate another recipe" : "Create my recipe"}
          </Button>
        </div>

        <div className="min-w-0">
          <Card className="min-h-[24rem]">
            <CardContent className="p-6">
              <AnimatePresence mode="wait" initial={false}>
                {generating ? (
                  <motion.div key="loading" exit={{ opacity: 0 }} className="py-10">
                    <LoadingAnimation label="Balancing flavors and checking your diet rules…" />
                    <div className="mx-auto mt-8 max-w-sm space-y-2.5">
                      {[0, 1, 2].map((i) => (
                        <div key={i} className="skeleton h-4 rounded-full" style={{ width: `${92 - i * 16}%` }} />
                      ))}
                    </div>
                  </motion.div>
                ) : result ? (
                  <GeneratedRecipePanel
                    key={`${result.recipe.name}-${result.recipeId ?? "unsaved"}`}
                    data={result}
                    onAddMissing={() => void addMissingToShopping()}
                  />
                ) : (
                  <motion.div key="idle" exit={{ opacity: 0 }}>
                    <EmptyState
                      kind="recipe"
                      title="Your recipe will appear here"
                      description="Tap “Create my recipe”. Every ingredient, quantity, step and nutrition value appears here, and it's checked against your rules."
                    />
                  </motion.div>
                )}
              </AnimatePresence>
            </CardContent>
          </Card>
        </div>
      </div>
    </PageLayout>
  );
}

function GeneratedRecipePanel({
  data,
  onAddMissing,
}: {
  data: GenerateResponse;
  onAddMissing: () => void;
}) {
  const reduce = useReducedMotion();
  const { recipe } = data;
  const passed = data.validation?.passed ?? true;
  const nutrition =
    data.nutrition ??
    estimateRecipeNutrition({
      calories: recipe.nutrition?.calories,
      protein: recipe.nutrition?.protein,
      carbs: recipe.nutrition?.carbs,
      fat: recipe.nutrition?.fat,
      ingredients: recipe.ingredients.map((i) => ({ canonicalName: i.canonicalName })),
      dietaryTags: recipe.dietaryTags,
    });
  const missingCount = recipe.ingredients.filter((i) => !i.available && !i.optional).length;

  return (
    <motion.article
      initial={reduce ? false : { opacity: 0, y: 18, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.45, ease: EASE }}
      className="space-y-6"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="purple">
          <Sparkles className="mr-1 h-3 w-3" aria-hidden="true" /> ✨ AI Generated
        </Badge>
        <Badge variant={passed ? "success" : "danger"}>{passed ? "Diet-compliant" : "Needs review"}</Badge>
        {data.saved && <Badge>Saved to your recipes</Badge>}
      </div>

      {/* Recipe-specific photo: polls the generation job until it completes or fails. */}
      <div className="relative h-56 w-full overflow-hidden rounded-[1.75rem] border border-line bg-peach/25 sm:h-64">
        <RecipeImage
          recipe={{
            id: data.recipeId,
            name: recipe.name,
            description: recipe.description,
            cuisine: recipe.cuisine,
            image: recipe.image ?? null,
            isAiGenerated: true,
          }}
          alt={recipe.name}
          loading="eager"
          status={data.imageStatus ?? "pending"}
          recipeId={data.recipeId}
          allowRetry
          className="h-full w-full object-cover"
        />
      </div>

      <div>
        <h2 className="text-2xl font-extrabold tracking-tight text-ink">{recipe.name}</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-muted">{recipe.description}</p>
      </div>

      <div className="flex gap-3 rounded-2xl border border-peach-border bg-peach-soft p-4 text-sm text-ink">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-deep" aria-hidden="true" />
        <p>
          <strong>Why it was created: </strong>
          {recipe.whyCreated}
        </p>
      </div>

      {data.validation && !passed && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {data.validation.violations.join("; ")}
        </div>
      )}

      <div className="flex flex-wrap gap-2 text-xs font-semibold text-ink-soft">
        <span className="inline-flex items-center gap-1.5 rounded-2xl bg-cream px-3 py-1.5">
          <Clock className="h-3.5 w-3.5 text-brand-deep" aria-hidden="true" /> {recipe.preparationTime} min prep · {recipe.cookingTime} min cook
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-2xl bg-cream px-3 py-1.5">
          <Users className="h-3.5 w-3.5 text-brand-deep" aria-hidden="true" /> {recipe.servings} servings
        </span>
        <span className="rounded-2xl bg-cream px-3 py-1.5 capitalize">{recipe.difficulty}</span>
        <span className="rounded-2xl bg-cream px-3 py-1.5 capitalize">{recipe.cuisine}</span>
      </div>

      {nutrition && (
        <div>
          <p className="mb-2 flex items-center gap-1.5 text-xs font-bold tracking-wide text-muted uppercase">
            <Flame className="h-3.5 w-3.5 text-brand-deep" aria-hidden="true" /> Estimated nutrition per serving
          </p>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {[
              { label: "Calories", value: `${nutrition.calories}`, estimated: false },
              { label: "Protein", value: `${nutrition.protein}g`, estimated: false },
              { label: "Carbs", value: `${nutrition.carbs}g`, estimated: false },
              { label: "Fat", value: `${nutrition.fat}g`, estimated: false },
              { label: "Fiber", value: `~${nutrition.fiber}g`, estimated: true },
              { label: "Sugar", value: `~${nutrition.sugar}g`, estimated: true },
            ].map((m) => (
              <div key={m.label} className="rounded-2xl border border-line bg-cream p-2.5 text-center">
                <p className="text-sm font-extrabold text-ink">{m.value}</p>
                <p className="text-[11px] font-semibold text-muted">{m.label}</p>
                {m.estimated && <p className="text-[9px] text-muted-soft">estimated</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        <div>
          <p className="mb-2 text-xs font-bold tracking-wide text-muted uppercase">Ingredients</p>
          <ul className="space-y-1.5">
            {recipe.ingredients.map((ing, idx) => (
              <motion.li
                key={`${ing.canonicalName}-${idx}`}
                initial={reduce ? false : { opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: idx * 0.05 }}
                className={cn(
                  "flex items-center justify-between gap-2 rounded-2xl border px-3 py-2 text-sm",
                  ing.available ? "border-sage-line bg-sage/50 text-sage-ink" : "border-peach-border bg-peach-soft text-spice",
                )}
              >
                <span className="font-semibold">
                  {ing.available ? "✓ " : ing.optional ? "○ " : "+ "}
                  {titleCase(ing.name)}
                  {ing.optional ? " (optional)" : ""}
                </span>
                <span className="text-xs font-bold">
                  {ing.quantity} {ing.unit}
                </span>
              </motion.li>
            ))}
          </ul>
          {missingCount > 0 && (
            <p className="mt-2 text-xs text-muted">
              “+” items aren&apos;t in your pantry. Add them to your shopping list below.
            </p>
          )}
        </div>

        <div>
          <p className="mb-2 text-xs font-bold tracking-wide text-muted uppercase">Instructions</p>
          <ol className="space-y-2.5">
            {recipe.instructions.map((step, idx) => (
              <motion.li
                key={idx}
                initial={reduce ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.1 + idx * 0.07 }}
                className="flex gap-3 rounded-2xl border border-line bg-ivory p-3 text-sm leading-relaxed text-ink"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-peach text-xs font-bold text-brand-deep">
                  {idx + 1}
                </span>
                <span className="whitespace-pre-line">{step.replace(/^Step\s+\d+\s*—\s*/, "")}</span>
              </motion.li>
            ))}
          </ol>
        </div>
      </div>

      {recipe.substitutions?.length > 0 && (
        <div className="rounded-2xl border border-line bg-cream p-4">
          <p className="mb-2 text-xs font-bold tracking-wide text-muted uppercase">Suggested substitutions</p>
          <ul className="space-y-1 text-sm text-ink-soft">
            {recipe.substitutions.map((s, idx) => (
              <li key={`${s.original}-${idx}`}>
                <strong className="text-ink">{titleCase(s.original)}</strong> → {titleCase(s.substitute)}
                {s.note ? ` — ${s.note}` : ""}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap gap-2.5 border-t border-line pt-5">
        {data.recipeId && (
          <Link href={`/recipes/${data.recipeId}`}>
            <Button>
              Open saved recipe <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </Link>
        )}
        <Button variant="secondary" onClick={onAddMissing} disabled={missingCount === 0}>
          <ShoppingCart className="h-4 w-4" aria-hidden="true" /> Add missing to shopping list
        </Button>
        <Link href="/recipes">
          <Button variant="outline">
            <RefreshCw className="h-4 w-4" aria-hidden="true" /> Compare with saved matches
          </Button>
        </Link>
      </div>
    </motion.article>
  );
}
