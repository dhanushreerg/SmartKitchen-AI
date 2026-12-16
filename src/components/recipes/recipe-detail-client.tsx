
"use client";

import { LoadingAnimation, StaggerGroup, StaggerItem } from "@/components/shared/motion";
import { PageLayout } from "@/components/shared/page-layout";
import { Badge } from "@/components/ui/badge";
import { AnimatedCheckbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ProgressBar } from "@/components/ui/progress";
import { Tabs, type TabDef } from "@/components/ui/tabs";
import { api } from "@/lib/client";
import { estimateRecipeNutrition } from "@/lib/diet/nutrition";
import { RecipeImage } from "@/lib/recipes/RecipeImage";
import { cn, formatPercent, titleCase } from "@/lib/utils";
import type { MatchResult, RecipeWithDetails, ScoreBreakdown, SubstitutionSuggestion } from "@/types";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Activity,
  BookOpen,
  ChevronRight,
  Heart,
  ListChecks,
  MessageCircle,
  Minus,
  Plus,
  Replace,
  ShoppingCart,
  Sparkles,
  Star,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

type DetailTab = "ingredients" | "instructions" | "nutrition";

const TABS: TabDef[] = [
  { id: "ingredients", label: "Ingredients", icon: ListChecks },
  { id: "instructions", label: "Instructions", icon: BookOpen },
  { id: "nutrition", label: "Nutrition", icon: Activity },
];

/** Maximum contribution of each score component, used to scale the breakdown bars. */
const SCORE_ROWS: Array<{ key: keyof ScoreBreakdown["weighted"]; label: string; max: number }> = [
  { key: "ingredientCoverage", label: "Ingredient match", max: 45 },
  { key: "pantryUtilization", label: "Pantry utilization", max: 20 },
  { key: "missingIngredientPenalty", label: "Few missing ingredients", max: 15 },
  { key: "timeScore", label: "Cooking time", max: 10 },
  { key: "preferenceScore", label: "Preference match", max: 10 },
  { key: "wasteReduction", label: "Waste reduction", max: 5 },
];

type IngredientStatus = "available" | "partial" | "missing" | "optional";

const STATUS_STYLE: Record<IngredientStatus, { label: string; badge: "success" | "warning" | "danger" | "default" }> = {
  available: { label: "Available", badge: "success" },
  partial: { label: "Partial", badge: "warning" },
  missing: { label: "Missing", badge: "danger" },
  optional: { label: "Optional", badge: "default" },
};

/** Parse the structured step string produced by buildCookingInstructions. */
function parseStructuredStep(instruction: string): {
  title: string;
  action: string;
  heat?: string;
  time?: string;
  visualCue?: string;
  tip?: string;
} {
  const text = instruction.replace(/^Step\s+\d+\s*—\s*/, "").trim();
  const titleEnd = text.indexOf(":");
  const title = titleEnd > -1 ? text.slice(0, titleEnd).trim() : "";
  const body = titleEnd > -1 ? text.slice(titleEnd + 1).trim() : text;

  const markers = ["Heat:", "Time:", "Look for:", "Tip:"];
  const lowerBody = body.toLowerCase();
  const cuts: Array<{ label: string; start: number; end: number }> = [];

  for (const marker of markers) {
    const idx = lowerBody.indexOf(marker.toLowerCase());
    if (idx === -1) continue;

    let end = body.length;

    for (const other of markers) {
      if (other === marker) continue;
      const otherIdx = lowerBody.indexOf(other.toLowerCase(), idx + marker.length);
      if (otherIdx !== -1 && otherIdx < end) end = otherIdx;
    }

    cuts.push({ label: marker, start: idx, end });
  }

  cuts.sort((a, b) => a.start - b.start);

  const action = (cuts.length > 0 ? body.slice(0, cuts[0].start) : body)
    .replace(/\s*\.$/, "")
    .trim();

  const pick = (label: string): string | undefined => {
    const cut = cuts.find((c) => c.label === label);
    if (!cut) return undefined;

    return body
      .slice(cut.start + label.length, cut.end)
      .trim()
      .replace(/\s*\.$/, "")
      .trim();
  };

  return {
    title,
    action,
    heat: pick("Heat:"),
    time: pick("Time:"),
    visualCue: pick("Look for:"),
    tip: pick("Tip:"),
  };
}

export function RecipeDetailClient({ id }: { id: number }) {
  const reduce = useReducedMotion();

  const [recipe, setRecipe] = useState<RecipeWithDetails | null>(null);
  const [match, setMatch] = useState<MatchResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [servings, setServings] = useState(2);
  const [tab, setTab] = useState<DetailTab>("ingredients");
  const [isFav, setIsFav] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [gathered, setGathered] = useState<Record<string, boolean>>({});
  const [doneSteps, setDoneSteps] = useState<Record<number, boolean>>({});
  const [focusStep, setFocusStep] = useState<number | null>(null);
  const [subs, setSubs] = useState<SubstitutionSuggestion[]>([]);
  const [subAnswer, setSubAnswer] = useState<string | null>(null);
  const [missingQuery, setMissingQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [chatLog, setChatLog] = useState<Array<{ role: "user" | "assistant"; text: string }>>([]);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const data = await api<{ recipe: RecipeWithDetails; match: MatchResult | null }>(
          `/api/recipes/${id}`
        );

        if (cancelled) return;

        setRecipe(data.recipe);
        setServings(data.recipe.servings || 2);
        setMatch(data.match);
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Couldn't load this recipe.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    api<{ favorites: Array<{ id: number }> }>("/api/favorites")
      .then((data) => {
        if (!cancelled) {
          setIsFav(data.favorites.some((f) => f.id === id));
        }
      })
      .catch(() => null);

    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    if (!toast) return;

    const timer = window.setTimeout(() => setToast(null), 3200);

    return () => window.clearTimeout(timer);
  }, [toast]);

  const statusByCanonical = useMemo(() => {
    const map = new Map<string, { status: IngredientStatus; detail?: string }>();

    match?.availableIngredients.forEach((i) => {
      map.set(i.canonicalName, { status: "available" });
    });

    match?.partialIngredients.forEach((i) =>
      map.set(i.canonicalName, {
        status: "partial",
        detail: `You have ${i.availableQuantity} of ${i.requiredQuantity} ${i.requiredUnit}`,
      }),
    );

    match?.missingIngredients.forEach((i) => {
      map.set(i.canonicalName, { status: "missing" });
    });

    return map;
  }, [match]);

  if (loading) {
    return (
      <PageLayout>
        <LoadingAnimation label="Opening your recipe…" className="py-16" />
      </PageLayout>
    );
  }

  if (error || !recipe) {
    return (
      <PageLayout size="narrow">
        <Card className="p-8 text-center">
          <p className="text-rose-700">{error || "Recipe not found."}</p>
          <Link href="/recipes" className="mt-3 inline-block font-semibold text-brand-deep">
            ← Back to Explore Recipes
          </Link>
        </Card>
      </PageLayout>
    );
  }

  const baseServings = recipe.servings || 2;
  const scale = servings / baseServings;

  const imageSource = {
    id: recipe.id,
    name: recipe.name,
    description: recipe.description,
    cuisine: recipe.cuisine,
    image: recipe.image,
    isAiGenerated: recipe.isAiGenerated,
  };

  const nutrition = estimateRecipeNutrition({
    calories: recipe.nutrition?.calories,
    protein: recipe.nutrition?.protein,
    carbs: recipe.nutrition?.carbs,
    fat: recipe.nutrition?.fat,
    ingredients: recipe.ingredients.map((i) => ({ canonicalName: i.canonicalName })),
    dietaryTags: recipe.dietaryTags,
  });

  const breakdown = match?.scoreBreakdown;

  const ingredientRows = recipe.ingredients.map((ing) => {
    const found = statusByCanonical.get(ing.canonicalName);
    const status: IngredientStatus = ing.optional && !found ? "optional" : found?.status ?? "missing";
    const key = ing.canonicalName;
    const checked = gathered[key] ?? status === "available";

    return { ing, key, status, detail: found?.detail, checked };
  });

  const readyCount = ingredientRows.filter(
    (row) => row.status === "available" || row.checked
  ).length;

  const doneCount = recipe.instructions.filter((s) => doneSteps[s.id]).length;

  function scaled(quantity: number): string {
    const value = Math.round(quantity * scale * 100) / 100;

    return Number.isInteger(value)
      ? String(value)
      : value.toFixed(1).replace(/\.0$/, "");
  }

  async function toggleFavorite() {
    const next = !isFav;
    setIsFav(next);

    try {
      await api("/api/favorites", {
        method: "POST",
        body: JSON.stringify({
          recipeId: id,
          action: next ? "favorite" : "unfavorite",
        }),
      });

      setToast(next ? "Saved to your favorites" : "Removed from favorites");
    } catch {
      setIsFav(!next);
      setToast("Couldn't update favorites. Please try again.");
    }
  }

  async function markCooked() {
    await api("/api/favorites", {
      method: "POST",
      body: JSON.stringify({
        recipeId: id,
        action: "cooked",
      }),
    });

    setToast("Marked as cooked. SmartKitchen learns from this.");
  }

  async function addMissingToShopping() {
    if (!match) return;

    const items = [
      ...match.missingIngredients,
      ...match.partialIngredients.map((p) => ({
        ...p,
        requiredQuantity: Math.max(0, p.requiredQuantity - p.availableQuantity),
      })),
    ];

    if (!items.length) {
      setToast("Nothing missing. You already have everything for this recipe.");
      return;
    }

    await api("/api/shopping-list", {
      method: "POST",
      body: JSON.stringify({
        items: items.map((i) => ({
          name: i.name,
          quantity: i.requiredQuantity,
          unit: i.requiredUnit,
          recipeId: id,
        })),
      }),
    });

    setToast(
      `${items.length} missing item${items.length === 1 ? "" : "s"} added to your shopping list.`
    );
  }

  async function findSubs(ingredient: string) {
    setBusy(true);

    try {
      const data = await api<{
        suggestions: SubstitutionSuggestion[];
        answer: string;
      }>("/api/substitutions", {
        method: "POST",
        body: JSON.stringify({
          missingIngredient: ingredient,
          recipeId: id,
          question: missingQuery || `I don't have ${ingredient}`,
        }),
      });

      setSubs(data.suggestions);
      setSubAnswer(data.answer);
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Substitution lookup failed");
    } finally {
      setBusy(false);
    }
  }

  async function sendChat(e: React.FormEvent) {
    e.preventDefault();

    if (!chatInput.trim()) return;

    const msg = chatInput.trim();

    setChatInput("");
    setChatLog((l) => [...l, { role: "user", text: msg }]);

    try {
      if (
        msg.toLowerCase().includes("don't have") ||
        msg.toLowerCase().includes("dont have")
      ) {
        const ingredient =
          msg.replace(/i don't have|i dont have|don't have|dont have/gi, "").trim() ||
          match?.missingIngredients[0]?.name ||
          "milk";

        const data = await api<{
          answer: string;
          suggestions: SubstitutionSuggestion[];
        }>("/api/substitutions", {
          method: "POST",
          body: JSON.stringify({
            missingIngredient: ingredient,
            recipeId: id,
            question: msg,
          }),
        });

        setSubs(data.suggestions);
        setChatLog((l) => [...l, { role: "assistant", text: data.answer }]);
      } else {
        const data = await api<{ reply: string }>("/api/chat", {
          method: "POST",
          body: JSON.stringify({
            message: msg,
            recipeId: id,
            mode: "chat",
          }),
        });

        setChatLog((l) => [...l, { role: "assistant", text: data.reply }]);
      }
    } catch {
      setChatLog((l) => [
        ...l,
        {
          role: "assistant",
          text: "The assistant is unavailable right now. Try the substitutions panel.",
        },
      ]);
    }
  }

  return (
    <PageLayout>
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-muted"
      >
        <Link href="/" className="hover:text-brand-deep">
          Home
        </Link>

        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />

        <Link href="/recipes" className="hover:text-brand-deep">
          Explore Recipes
        </Link>

        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />

        <span aria-current="page" className="truncate text-ink">
          {recipe.name}
        </span>
      </nav>

      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast}
            role="status"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="rounded-2xl border border-sage-line bg-sage px-4 py-3 text-sm font-medium text-sage-ink"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>

      <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
        <div className="min-w-0 space-y-6">
          <div className="overflow-hidden rounded-[2rem] border border-line bg-ivory shadow-[0_14px_38px_rgba(48,35,29,0.06)]">
            <div className="relative h-64 w-full overflow-hidden sm:h-80">
              <motion.div
                initial={reduce ? false : { scale: 1.04 }}
                animate={{ scale: 1 }}
                transition={{ duration: 0.5 }}
                className="h-full w-full"
              >
                <RecipeImage
                  recipe={imageSource}
                  alt={recipe.name}
                  loading="eager"
                  status={recipe.imageStatus}
                  recipeId={recipe.id}
                  allowRetry
                  className="h-full w-full object-cover"
                />
              </motion.div>

              <div className="absolute inset-0 bg-gradient-to-t from-ink/70 via-transparent to-transparent" />

              {recipe.isAiGenerated && (
                <Badge variant="purple" className="absolute top-4 left-4 bg-ivory/95">
                  <Sparkles className="mr-1 h-3 w-3 text-brand-deep" aria-hidden="true" />
                  AI Generated Recipe
                </Badge>
              )}
            </div>

            <div className="p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <h1 className="text-3xl font-extrabold tracking-tight text-ink">
                    {recipe.name}
                  </h1>

                  <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
                    {recipe.description}
                  </p>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <Badge variant="info">{recipe.totalTime} min</Badge>
                    <Badge>{titleCase(recipe.difficulty)}</Badge>
                    <Badge>{titleCase(recipe.cuisine)}</Badge>
                    <Badge>{titleCase(recipe.mealType)}</Badge>

                    {recipe.dietaryTags.map((t) => (
                      <Badge key={t} variant="success">
                        {titleCase(t)}
                      </Badge>
                    ))}
                  </div>
                </div>

                {match && (
                  <div className="rounded-2xl border border-line bg-cream p-4 text-center">
                    <p className="text-xs font-bold tracking-wide text-muted uppercase">
                      Smart score
                    </p>

                    <p className="text-3xl font-extrabold text-brand-deep">
                      {Math.round(match.score)}
                      <span className="text-base text-muted-soft">/100</span>
                    </p>

                    <p className="text-xs font-medium text-muted">
                      {formatPercent(match.ingredientCoverage)} match
                    </p>
                  </div>
                )}
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line-soft pt-4">
                <div className="flex flex-wrap gap-2">
                  <motion.div whileTap={reduce ? undefined : { scale: 1.1 }}>
                    <Button
                      onClick={() => void toggleFavorite()}
                      variant="outline"
                      aria-pressed={isFav}
                    >
                      <Heart
                        className={cn(
                          "h-4 w-4",
                          isFav
                            ? "fill-brand-deep text-brand-deep"
                            : "text-brand-deep"
                        )}
                        aria-hidden="true"
                      />

                      {isFav ? "Saved" : "Favorite"}
                    </Button>
                  </motion.div>

                  <Button onClick={() => void markCooked()} variant="outline">
                    <Star className="h-4 w-4 text-brand" aria-hidden="true" />
                    Mark Cooked
                  </Button>

                  <Button onClick={() => void addMissingToShopping()} variant="secondary">
                    <ShoppingCart className="h-4 w-4" aria-hidden="true" />
                    Add Missing to Shopping List
                  </Button>
                </div>

                <div className="inline-flex items-center gap-2 rounded-2xl border border-line-strong bg-cream px-3 py-1.5">
                  <Users className="h-4 w-4 text-muted" aria-hidden="true" />

                  <span className="text-xs font-semibold text-muted">
                    Servings
                  </span>

                  <button
                    type="button"
                    aria-label="Decrease servings"
                    onClick={() => setServings((s) => Math.max(1, s - 1))}
                    className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-xl bg-peach/70 text-ink hover:bg-peach"
                  >
                    <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>

                  <span className="min-w-[1.25rem] text-center text-sm font-bold text-ink">
                    {servings}
                  </span>

                  <button
                    type="button"
                    aria-label="Increase servings"
                    onClick={() => setServings((s) => Math.min(12, s + 1))}
                    className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-xl bg-peach/70 text-ink hover:bg-peach"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          <Card>
            <CardContent className="space-y-5 p-5">
              <Tabs
                tabs={TABS}
                value={tab}
                onChange={(id) => setTab(id as DetailTab)}
                label="Recipe sections"
              />

              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={tab}
                  role="tabpanel"
                  id={`panel-${tab}`}
                  aria-labelledby={`tab-${tab}`}
                  initial={reduce ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduce ? undefined : { opacity: 0, y: -6 }}
                  transition={{ duration: 0.2 }}
                  className="space-y-4"
                >
                  {tab === "ingredients" && (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <ProgressBar
                          value={
                            ingredientRows.length
                              ? readyCount / ingredientRows.length
                              : 0
                          }
                          label={`${readyCount} of ${ingredientRows.length} ingredients ready`}
                          className="max-w-md flex-1"
                        />

                        <span className="text-xs font-medium text-muted">
                          Scaled for {servings}{" "}
                          {servings === 1 ? "serving" : "servings"}
                        </span>
                      </div>

                      <StaggerGroup className="space-y-2">
                        {ingredientRows.map((row) => {
                          const style = STATUS_STYLE[row.status];
                          const canSubstitute =
                            row.status === "missing" || row.status === "partial";

                          return (
                            <StaggerItem key={row.key}>
                              <div
                                className={cn(
                                  "flex flex-wrap items-center gap-3 rounded-2xl border px-3.5 py-3 transition-colors",
                                  row.checked
                                    ? "border-sage-line bg-sage/50"
                                    : "border-line bg-ivory"
                                )}
                              >
                                <AnimatedCheckbox
                                  checked={row.checked}
                                  onChange={(next) =>
                                    setGathered((prev) => ({
                                      ...prev,
                                      [row.key]: next,
                                    }))
                                  }
                                  label={`Mark ${titleCase(row.ing.name)} gathered`}
                                />

                                <div className="min-w-0 flex-1">
                                  <p
                                    className={cn(
                                      "text-sm font-bold text-ink",
                                      row.checked &&
                                        "text-muted line-through decoration-brand/60"
                                    )}
                                  >
                                    {titleCase(row.ing.name)}
                                  </p>

                                  <p className="text-xs text-muted">
                                    {scaled(row.ing.quantity)} {row.ing.unit}
                                    {row.ing.optional ? " · optional" : ""}
                                    {row.detail ? ` · ${row.detail}` : ""}
                                  </p>
                                </div>

                                <Badge variant={style.badge}>
                                  {style.label}
                                </Badge>

                                {canSubstitute && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => void findSubs(row.ing.name)}
                                  >
                                    <Replace className="h-3.5 w-3.5" aria-hidden="true" />
                                    Find substitutes
                                  </Button>
                                )}
                              </div>
                            </StaggerItem>
                          );
                        })}
                      </StaggerGroup>
                    </>
                  )}

                  {tab === "instructions" && (
                    <>
                      {/* Cooking progress summary */}
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-cream px-4 py-3">
                        <div className="flex items-center gap-3">
                          <span className="rounded-full bg-brand px-3 py-1 text-xs font-bold text-white">
                            {doneCount}/{recipe.instructions.length} done
                          </span>

                          <span className="text-xs text-muted">
                            {recipe.instructions.length - doneCount} step
                            {recipe.instructions.length - doneCount === 1 ? "" : "s"}{" "}
                            remaining
                          </span>
                        </div>

                        <div className="flex gap-2">
                          {focusStep !== null && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setFocusStep(null)}
                            >
                              Exit focus
                            </Button>
                          )}

                          <Button
                            size="sm"
                            variant={focusStep !== null ? "primary" : "outline"}
                            onClick={() =>
                              setFocusStep(focusStep === null ? 0 : focusStep)
                            }
                          >
                            {focusStep === null
                              ? "Enter focus mode"
                              : "In focus mode"}
                          </Button>
                        </div>
                      </div>

                      {/* Focus mode: one step at a time */}
                      {focusStep !== null && (
                        <div className="rounded-2xl border border-brand bg-gradient-to-br from-peach-soft via-ivory to-sage/30 p-5">
                          <div className="flex items-start gap-3">
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand font-extrabold text-white">
                              {focusStep + 1}
                            </span>

                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-bold uppercase tracking-wider text-brand-deep">
                                Current step
                              </p>

                              <h3 className="mt-1 text-lg font-extrabold text-ink">
                                {parseStructuredStep(
                                  recipe.instructions[focusStep]?.instruction ?? ""
                                ).title || `Step ${focusStep + 1}`}
                              </h3>

                              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink">
                                {parseStructuredStep(
                                  recipe.instructions[focusStep]?.instruction ?? ""
                                ).action}
                              </p>

                              {parseStructuredStep(
                                recipe.instructions[focusStep]?.instruction ?? ""
                              ).heat && (
                                <p className="mt-2 text-xs font-semibold text-spice">
                                  Heat:{" "}
                                  {
                                    parseStructuredStep(
                                      recipe.instructions[focusStep]?.instruction ?? ""
                                    ).heat
                                  }
                                </p>
                              )}

                              {parseStructuredStep(
                                recipe.instructions[focusStep]?.instruction ?? ""
                              ).time && (
                                <p className="mt-1 text-xs font-semibold text-brand-deep">
                                  Time:{" "}
                                  {
                                    parseStructuredStep(
                                      recipe.instructions[focusStep]?.instruction ?? ""
                                    ).time
                                  }
                                </p>
                              )}

                              {parseStructuredStep(
                                recipe.instructions[focusStep]?.instruction ?? ""
                              ).visualCue && (
                                <p className="mt-1 text-xs italic text-muted">
                                  Look for:{" "}
                                  {
                                    parseStructuredStep(
                                      recipe.instructions[focusStep]?.instruction ?? ""
                                    ).visualCue
                                  }
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="mt-4 flex justify-between">
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={focusStep === 0}
                              onClick={() =>
                                setFocusStep((s) => Math.max(0, (s ?? 0) - 1))
                              }
                            >
                              ← Previous
                            </Button>

                            <Button
                              size="sm"
                              variant="primary"
                              onClick={() => {
                                setDoneSteps((prev) => ({
                                  ...prev,
                                  [recipe.instructions[focusStep]?.id ?? focusStep]: true,
                                }));

                                if (focusStep < recipe.instructions.length - 1) {
                                  setFocusStep(focusStep + 1);
                                }
                              }}
                            >
                              Mark done & next →
                            </Button>
                          </div>
                        </div>
                      )}

                      {/* Step list */}
                      <ol className="space-y-3">
                        {recipe.instructions.map((step, idx) => {
                          const done = Boolean(doneSteps[step.id]);
                          const parsed = parseStructuredStep(step.instruction);
                          const isCurrent = focusStep === idx;

                          return (
                            <li
                              key={step.id}
                              className={cn(
                                "rounded-2xl border p-4 transition-colors",
                                done
                                  ? "border-sage-line bg-sage/50"
                                  : isCurrent
                                    ? "border-brand bg-peach-soft/50"
                                    : "border-line bg-ivory"
                              )}
                            >
                              <div className="flex gap-3">
                                <AnimatedCheckbox
                                  checked={done}
                                  onChange={(next) =>
                                    setDoneSteps((prev) => ({
                                      ...prev,
                                      [step.id]: next,
                                    }))
                                  }
                                  label={`Mark step ${step.stepNumber} done`}
                                />

                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2">
                                    <span
                                      className={cn(
                                        "inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold",
                                        done
                                          ? "bg-sage text-sage-ink"
                                          : isCurrent
                                            ? "bg-brand text-white"
                                            : "bg-cream text-muted"
                                      )}
                                    >
                                      {step.stepNumber}
                                    </span>

                                    <p
                                      className={cn(
                                        "text-sm font-bold text-ink",
                                        done && "text-muted line-through"
                                      )}
                                    >
                                      {parsed.title || `Step ${step.stepNumber}`}
                                    </p>

                                    {isCurrent && (
                                      <span className="ml-auto rounded-full bg-brand px-2 py-0.5 text-[10px] font-bold text-white">
                                        Current
                                      </span>
                                    )}
                                  </div>

                                  <p
                                    className={cn(
                                      "mt-1.5 whitespace-pre-line text-sm leading-relaxed text-ink",
                                      done && "text-muted"
                                    )}
                                  >
                                    {parsed.action}
                                  </p>

                                  <div className="mt-2 flex flex-wrap gap-2 text-xs">
                                    {parsed.heat && (
                                      <span className="rounded-md bg-peach px-2 py-1 font-semibold text-spice">
                                        Heat: {parsed.heat}
                                      </span>
                                    )}

                                    {parsed.time && (
                                      <span className="rounded-md bg-peach px-2 py-1 font-semibold text-brand-deep">
                                        Time: {parsed.time}
                                      </span>
                                    )}
                                  </div>

                                  {parsed.visualCue && (
                                    <p className="mt-1.5 text-xs italic text-muted">
                                      Look for: {parsed.visualCue}
                                    </p>
                                  )}

                                  {parsed.tip && (
                                    <p className="mt-1.5 text-xs text-brand-deep">
                                      💡 Tip: {parsed.tip}
                                    </p>
                                  )}
                                </div>
                              </div>
                            </li>
                          );
                        })}
                      </ol>

                      {/* Beginner guidance */}
                      <div className="rounded-2xl border border-line bg-cream p-4 text-xs text-muted">
                        <p className="font-semibold text-ink">Before you start</p>

                        <p className="mt-1">
                          Prep all ingredients listed above. Wash and chop produce,
                          measure spices, and have all equipment within reach before
                          heating the pan. Read every step once before you cook.
                        </p>

                        <p className="mt-3 font-semibold text-ink">After cooking</p>

                        <p className="mt-1">
                          Turn off the heat and let the dish rest 2-3 minutes before
                          serving. Store leftovers in an airtight container in the
                          refrigerator for up to 2-3 days. Reheat thoroughly before
                          eating.
                        </p>
                      </div>
                    </>
                  )}

                  {tab === "nutrition" && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
                        {[
                          {
                            label: "Calories",
                            value: `${nutrition.calories} kcal`,
                            estimated: false,
                          },
                          {
                            label: "Protein",
                            value: `${nutrition.protein}g`,
                            estimated: false,
                          },
                          {
                            label: "Carbs",
                            value: `${nutrition.carbs}g`,
                            estimated: false,
                          },
                          {
                            label: "Fat",
                            value: `${nutrition.fat}g`,
                            estimated: false,
                          },
                          {
                            label: "Fiber",
                            value: `~${nutrition.fiber}g`,
                            estimated: true,
                          },
                          {
                            label: "Sugar",
                            value: `~${nutrition.sugar}g`,
                            estimated: true,
                          },
                        ].map((m) => (
                          <div
                            key={m.label}
                            className="rounded-2xl border border-line bg-cream p-3 text-center"
                          >
                            <p className="text-base font-extrabold text-ink">
                              {m.value}
                            </p>

                            <p className="text-xs font-semibold text-muted">
                              {m.label}
                            </p>

                            {m.estimated && (
                              <p className="text-[10px] text-muted-soft">
                                estimated
                              </p>
                            )}
                          </div>
                        ))}
                      </div>

                      <p className="text-xs text-muted">
                        Per serving. Calories, protein, carbs and fat come from the
                        recipe dataset. Fiber and sugar are estimates and are not
                        lab-measured.
                      </p>
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>
            </CardContent>
          </Card>
        </div>

        <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Why this recipe?</CardTitle>
            </CardHeader>

            <CardContent className="space-y-4 text-sm">
              <p className="leading-relaxed text-ink">
                {match?.explanation ??
                  "Add pantry ingredients to see a personal match score."}
              </p>

              {breakdown && (
                <div className="space-y-3 rounded-2xl border border-line bg-cream p-4">
                  {SCORE_ROWS.map((row) => {
                    const value = breakdown.weighted[row.key];
                    const width = Math.min(
                      100,
                      Math.max(0, (value / row.max) * 100)
                    );

                    return (
                      <div key={row.key}>
                        <div className="flex items-center justify-between text-xs font-semibold text-ink-soft">
                          <span>{row.label}</span>
                          <span className="text-ink">+{value}</span>
                        </div>

                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-cream-deep">
                          <motion.div
                            className="h-full rounded-full bg-brand"
                            initial={reduce ? false : { width: 0 }}
                            animate={{ width: `${width}%` }}
                            transition={{ duration: 0.6, ease: "easeOut" }}
                          />
                        </div>
                      </div>
                    );
                  })}

                  <div className="border-t border-line pt-2 font-bold text-ink">
                    Final SmartKitchen score: {breakdown.finalScore}/100
                  </div>
                </div>
              )}

              <p className="text-xs text-muted">
                Prep {recipe.preparationTime} min · Cook {recipe.cookingTime} min
                · Total {recipe.totalTime} min
              </p>

              {recipe.equipment.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {recipe.equipment.map((e) => (
                    <Badge key={e}>{e}</Badge>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Missing something?</CardTitle>
            </CardHeader>

            <CardContent className="space-y-3">
              <div className="flex gap-2">
                <Input
                  aria-label="Ingredient you don't have"
                  placeholder="I don't have milk"
                  value={missingQuery}
                  onChange={(e) => setMissingQuery(e.target.value)}
                />

                <Button
                  onClick={() => {
                    const ing =
                      missingQuery.replace(/i don't have|i dont have/gi, "").trim() ||
                      match?.missingIngredients[0]?.name ||
                      "milk";

                    void findSubs(ing);
                  }}
                  disabled={busy}
                >
                  Ask
                </Button>
              </div>

              {subAnswer && (
                <p className="rounded-2xl bg-peach-soft px-3.5 py-2.5 text-sm text-ink">
                  {subAnswer}
                </p>
              )}

              <div className="space-y-2">
                {subs.map((s) => (
                  <motion.div
                    key={s.canonicalName}
                    initial={reduce ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="rounded-2xl border border-line bg-cream p-3.5 text-sm"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-bold text-ink">
                        {titleCase(s.substitute)}
                      </p>

                      <Badge variant="info">
                        {Math.round(s.confidence * 100)}%
                      </Badge>
                    </div>

                    <p className="mt-1 text-xs text-muted">
                      Use ~{s.quantity} {s.unit} · ratio {s.ratio}
                    </p>

                    <p className="mt-1 text-ink-soft">{s.effect}</p>

                    {s.notes && (
                      <p className="mt-1 text-xs text-muted-soft">{s.notes}</p>
                    )}
                  </motion.div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MessageCircle
                  className="h-4 w-4 text-brand-deep"
                  aria-hidden="true"
                />
                Recipe assistant
              </CardTitle>
            </CardHeader>

            <CardContent className="space-y-3">
              <div className="max-h-56 space-y-2 overflow-y-auto rounded-2xl border border-line bg-cream p-3.5 text-sm">
                {chatLog.length === 0 && (
                  <p className="text-muted">
                    Ask: “I don&apos;t have cheese”, “Can I use yogurt instead?”,
                    “Make it spicier?”
                  </p>
                )}

                {chatLog.map((m, i) => (
                  <motion.div
                    key={i}
                    initial={reduce ? false : { opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={cn(
                      "rounded-2xl px-3 py-2",
                      m.role === "user"
                        ? "ml-6 bg-brand text-ivory"
                        : "mr-6 bg-ivory text-ink shadow-sm"
                    )}
                  >
                    {m.text}
                  </motion.div>
                ))}
              </div>

              <form onSubmit={sendChat} className="flex gap-2">
                <Input
                  aria-label="Ask about this recipe"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Ask about this recipe…"
                />

                <Button type="submit">Send</Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    </PageLayout>
  );
}
