"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Tabs, type TabDef } from "@/components/ui/tabs";
import { onRecipeImageError } from "@/lib/recipes/RecipeImage";
import { api } from "@/lib/client";
import type { InspirationRecipe } from "@/lib/recipes/images";
import { titleCase } from "@/lib/utils";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Activity, ArrowRight, BookOpen, Clock, Flame, Heart, ListChecks, Minus, Plus, Sparkles, Users, X } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";

type DetailTab = "ingredients" | "steps" | "nutrition";

const TABS: TabDef[] = [
  { id: "ingredients", label: "Ingredients", icon: ListChecks },
  { id: "steps", label: "Instructions", icon: BookOpen },
  { id: "nutrition", label: "Nutrition", icon: Activity },
];

interface RecipeDetailModalProps {
  recipe: InspirationRecipe | null;
  onClose: () => void;
  isFavorited?: boolean;
  onToggleFavorite?: (recipeId: number) => void;
}

/** Recipe preview dialog shared by the landing page and any recipe list. */
export function RecipeDetailModal({ recipe, onClose, isFavorited = false, onToggleFavorite }: RecipeDetailModalProps) {
  // Keep the last recipe mounted while the close animation plays.
  const lastRecipe = useRef<InspirationRecipe | null>(null);
  if (recipe) lastRecipe.current = recipe;
  const shown = recipe ?? lastRecipe.current;

  return (
    <Modal open={recipe !== null} onClose={onClose} labelledBy="recipe-detail-title" className="max-w-3xl">
      {shown && (
        <RecipeDetailBody
          key={shown.displayTitle}
          recipe={shown}
          onClose={onClose}
          isFavorited={isFavorited}
          onToggleFavorite={onToggleFavorite}
        />
      )}
    </Modal>
  );
}

function RecipeDetailBody({
  recipe,
  onClose,
  isFavorited,
  onToggleFavorite,
}: {
  recipe: InspirationRecipe;
  onClose: () => void;
  isFavorited: boolean;
  onToggleFavorite?: (recipeId: number) => void;
}) {
  const reduce = useReducedMotion();
  const [servings, setServings] = useState(recipe.servings || 2);
  const [tab, setTab] = useState<DetailTab>("ingredients");
  const [fav, setFav] = useState(isFavorited);
  const scale = servings / (recipe.servings || 2);

  function scaled(quantity: number): string {
    const value = Math.round(quantity * scale * 100) / 100;
    return Number.isInteger(value) ? String(value) : value.toFixed(1).replace(/\.0$/, "");
  }

  async function toggleFavorite() {
    if (recipe.id == null) return;
    const next = !fav;
    setFav(next);
    onToggleFavorite?.(recipe.id);
    try {
      await api("/api/favorites", {
        method: "POST",
        body: JSON.stringify({ recipeId: recipe.id, action: next ? "favorite" : "unfavorite" }),
      });
    } catch {
      setFav(!next);
      onToggleFavorite?.(recipe.id);
    }
  }

  const macros = [
    { label: "Calories", value: `${recipe.nutrition.calories}`, unit: "kcal", estimated: false },
    { label: "Protein", value: `${recipe.nutrition.protein}g`, unit: "", estimated: false },
    { label: "Carbs", value: `${recipe.nutrition.carbs}g`, unit: "", estimated: false },
    { label: "Fat", value: `${recipe.nutrition.fat}g`, unit: "", estimated: false },
    { label: "Fiber", value: `~${recipe.nutrition.fiber}g`, unit: "", estimated: true },
    { label: "Sugar", value: `~${recipe.nutrition.sugar}g`, unit: "", estimated: true },
  ];

  return (
    <>
      <div className="relative h-56 w-full overflow-hidden sm:h-64">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <motion.img
          initial={reduce ? false : { scale: 1.06 }}
          animate={{ scale: 1 }}
          transition={{ duration: 0.45 }}
          src={recipe.image}
          alt={recipe.displayTitle}
          className="h-full w-full object-cover"
          onError={onRecipeImageError}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-ink/85 via-ink/20 to-transparent" />
        <div className="absolute inset-x-4 top-4 flex items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            <Badge variant={recipe.isSamplePreview ? "warning" : "success"} className="bg-ivory/95">
              {recipe.isSamplePreview ? "Sample Recipe Preview" : "Kitchen Recipe"}
            </Badge>
            <Badge className="bg-ivory/90">{titleCase(recipe.cuisine)}</Badge>
          </div>
          <div className="flex items-center gap-2">
            {recipe.id != null && (
              <motion.button
                type="button"
                whileTap={reduce ? undefined : { scale: 1.25 }}
                onClick={() => void toggleFavorite()}
                aria-label={fav ? "Remove from favorites" : "Save to favorites"}
                aria-pressed={fav}
                className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-ivory/95 text-brand-deep shadow-md transition hover:bg-ivory"
              >
                <Heart className={`h-5 w-5 transition ${fav ? "fill-brand-deep text-brand-deep" : "text-ink"}`} aria-hidden="true" />
              </motion.button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close recipe preview"
              className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-ivory/95 text-ink shadow-md transition hover:bg-ivory"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>
        <div className="absolute inset-x-6 bottom-5 text-ivory">
          <h2 id="recipe-detail-title" className="text-2xl font-bold tracking-tight sm:text-3xl">
            {recipe.displayTitle}
          </h2>
          <p className="mt-1 line-clamp-2 text-sm text-cream/90">{recipe.description}</p>
        </div>
      </div>

      <div className="space-y-6 p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-cream px-4 py-3.5">
          <div className="flex flex-wrap items-center gap-4 text-sm font-medium text-ink">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-4 w-4 text-brand-deep" aria-hidden="true" />
              {recipe.totalTime} min total
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Flame className="h-4 w-4 text-brand-deep" aria-hidden="true" />
              {recipe.nutrition.calories} kcal / serving
            </span>
          </div>
          <div className="inline-flex items-center gap-2 rounded-2xl border border-line-strong bg-ivory px-2.5 py-1">
            <Users className="h-4 w-4 text-muted" aria-hidden="true" />
            <span className="text-xs font-semibold text-muted">Servings</span>
            <button
              type="button"
              aria-label="Decrease servings"
              onClick={() => setServings((s) => Math.max(1, s - 1))}
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-xl bg-peach/70 text-ink hover:bg-peach"
            >
              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <span className="min-w-[1.25rem] text-center text-sm font-bold text-ink">{servings}</span>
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

        <div className="flex flex-wrap gap-2">
          {recipe.dietaryTags.map((tag) => (
            <Badge key={tag} variant="success">
              {titleCase(tag)}
            </Badge>
          ))}
          <Badge>{titleCase(recipe.mealType)}</Badge>
        </div>

        <Tabs tabs={TABS} value={tab} onChange={(id) => setTab(id as DetailTab)} label="Recipe sections" />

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
          >
            {tab === "ingredients" && (
              <ul className="space-y-2">
                {recipe.ingredients.map((ing, idx) => (
                  <li
                    key={`${ing.name}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-2xl border border-line bg-ivory px-4 py-2.5 text-sm"
                  >
                    <span className="font-semibold text-ink">
                      {titleCase(ing.name)}
                      {ing.optional && <span className="ml-1 text-xs font-normal text-muted">(optional)</span>}
                    </span>
                    <span className="text-xs font-bold text-brand-deep">
                      {scaled(ing.quantity)} {ing.unit}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {tab === "steps" && (
              <ol className="space-y-3">
                {recipe.instructions.map((step, idx) => (
                  <li key={idx} className="flex gap-3 rounded-2xl border border-line bg-ivory p-3.5 text-sm leading-relaxed text-ink">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-peach text-xs font-bold text-brand-deep">
                      {idx + 1}
                    </span>
                    <span className="whitespace-pre-line">{step.replace(/^Step\s+\d+\s*—\s*/, "")}</span>
                  </li>
                ))}
              </ol>
            )}
            {tab === "nutrition" && (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
                  {macros.map((macro) => (
                    <div key={macro.label} className="rounded-2xl border border-line bg-ivory p-2.5 text-center">
                      <p className="text-base font-bold text-ink">{macro.value}</p>
                      <p className="text-[11px] font-semibold text-muted">{macro.label}</p>
                      {macro.estimated && <p className="text-[9px] text-muted-soft">estimated</p>}
                    </div>
                  ))}
                </div>
                <p className="text-xs text-muted">
                  Calories, protein, carbs and fat come from the recipe dataset. Fiber and sugar are estimates (~) and are
                  not lab-measured.
                </p>
              </div>
            )}
          </motion.div>
        </AnimatePresence>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <p className="text-xs text-muted">Previewing never changes your saved pantry.</p>
          <div className="flex flex-wrap gap-2.5">
            <Link href="/pantry" onClick={onClose}>
              <Button variant="warm">
                <Sparkles className="h-4 w-4 text-brand-deep" aria-hidden="true" /> Start Cooking
              </Button>
            </Link>
            {recipe.id != null ? (
              <Link href={`/recipes/${recipe.id}`} onClick={onClose}>
                <Button>
                  Try This Recipe <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </Link>
            ) : (
              <Link href="/recipes" onClick={onClose}>
                <Button>
                  Explore More Recipes <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </Link>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
