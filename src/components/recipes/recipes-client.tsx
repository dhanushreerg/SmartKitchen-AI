"use client";

import { ChefPipMascot } from "@/components/mascot/chef-pot-mascot";
import { RecipeCard } from "@/components/recipes/recipe-card";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingAnimation, StaggerGroup, StaggerItem } from "@/components/shared/motion";
import { PageHeader, PageLayout } from "@/components/shared/page-layout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { api } from "@/lib/client";
import { RecipeImage } from "@/lib/recipes/RecipeImage";
import type { GeneratedRecipe, NutritionInfo, RankedRecipe } from "@/types";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, Clock, Flame, Refrigerator, RefreshCw, Search, Sparkles, Users, Wand2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

const SEARCH_SUGGESTIONS = [
  "How to make biryani?",
  "What can I cook with eggs and tomatoes?",
  "High-protein vegetarian breakfast",
  "Healthy Karnataka breakfast under 20 minutes",
  "What can I cook without an oven?",
];

interface ParsedConstraints {
  intent: string;
  dish: string | null;
  ingredients: string[];
  excludedIngredients: string[];
  dietaryType: string | null;
  nutritionGoals: string[];
  minProteinG: number | null;
  maxCalories: number | null;
  cuisine: string | null;
  region: string | null;
  mealType: string | null;
  maxCookingTime: number | null;
  equipment: string[];
  excludedEquipment: string[];
  spiceLevel: number | null;
  sortBy: string;
  aiAssisted: boolean;
}

interface GeneratedSearchRecipe {
  recipe: GeneratedRecipe;
  recipeId: number | null;
  image: string;
  imageStatus: "pending" | "processing" | "completed" | "failed";
  nutrition: NutritionInfo;
}

interface Filters {
  sort: string;
  cuisine: string;
  region: string;
  mealType: string;
  diet: string;
  maxTime: string;
  difficulty: string;
  minCoverage: string;
}

const DEFAULT_FILTERS: Filters = {
  sort: "smart",
  cuisine: "",
  region: "",
  mealType: "",
  diet: "",
  maxTime: "",
  difficulty: "",
  minCoverage: "",
};

const INDIAN_REGIONS = [
  { id: "", label: "All Regions" },
  { id: "karnataka", label: "Karnataka" },
  { id: "andhra", label: "Andhra" },
  { id: "telangana", label: "Telangana" },
  { id: "tamil", label: "Tamil Nadu" },
  { id: "kerala", label: "Kerala" },
  { id: "punjabi", label: "Punjabi" },
  { id: "north_indian", label: "North Indian" },
  { id: "gujarati", label: "Gujarati" },
  { id: "maharashtrian", label: "Maharashtrian" },
];

interface Summary {
  total: number;
  ready: number;
  almost: number;
  needsShopping: number;
}

const EMPTY_SUMMARY: Summary = { total: 0, ready: 0, almost: 0, needsShopping: 0 };

const GROUPS = [
  { key: "ready", title: "Ready to Cook", category: "ready" },
  { key: "almost", title: "Almost Ready", category: "almost" },
  { key: "needs", title: "Needs Shopping", category: "needs_shopping" },
] as const;

function summarize(list: RankedRecipe[]): Summary {
  return {
    total: list.length,
    ready: list.filter((r) => r.match.category === "ready").length,
    almost: list.filter((r) => r.match.category === "almost").length,
    needsShopping: list.filter((r) => r.match.category === "needs_shopping").length,
  };
}

export function RecipesClient() {
  const [recipes, setRecipes] = useState<RankedRecipe[]>([]);
  const [summary, setSummary] = useState<Summary>(EMPTY_SUMMARY);
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [query, setQuery] = useState("");
  const [searchReply, setSearchReply] = useState<string | null>(null);
  const [searchHeading, setSearchHeading] = useState<string | null>(null);
  const [searchParsed, setSearchParsed] = useState<ParsedConstraints | null>(null);
  const [searchGenerated, setSearchGenerated] = useState<GeneratedSearchRecipe | null>(null);
  const [searchVariations, setSearchVariations] = useState<Array<{ id: number; name: string }>>([]);
  const [searchNoResults, setSearchNoResults] = useState(false);
  const [searchRelaxed, setSearchRelaxed] = useState<string[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchActive, setSearchActive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [resultKey, setResultKey] = useState(0);

  const load = useCallback(async (f: Filters) => {
    setLoading(true);
    setError(null);
    try {
      const data = await api<{ recipes: RankedRecipe[]; summary: Summary }>("/api/recipes/match", {
        method: "POST",
        body: JSON.stringify({
          sort: f.sort,
          cuisine: f.cuisine || null,
          mealType: f.mealType || null,
          diet: f.diet || null,
          maxTime: f.maxTime ? Number(f.maxTime) : null,
          difficulty: f.difficulty || null,
          minCoverage: f.minCoverage ? Number(f.minCoverage) : undefined,
        }),
      });
      setRecipes(data.recipes);
      setSummary(data.summary);
      setResultKey((k) => k + 1);
      setSearchActive(false);
      setSearchHeading(null);
      setSearchParsed(null);
      setSearchGenerated(null);
      setSearchVariations([]);
      setSearchNoResults(false);
      setSearchError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't match recipes right now.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(filters);
  }, [filters, load]);

  async function runSearch(text: string) {
    const message = text.trim();
    if (!message) return;
    setQuery(message);
    setLoading(true);
    setError(null);
    setSearchError(null);
    try {
      const data = await api<{
        reply: string;
        heading: string;
        parsed: ParsedConstraints;
        relaxedConstraints?: string[];
        recipes: RankedRecipe[];
        variations: Array<{ id: number; name: string }>;
        generated: GeneratedSearchRecipe | null;
        generationAvailable: boolean;
        noResults: boolean;
        error: string | null;
        counts: { scanned: number; matched: number };
      }>("/api/chat", {
        method: "POST",
        body: JSON.stringify({ message, mode: "search" }),
      });
      setSearchReply(data.reply);
      setSearchHeading(data.heading);
      setSearchParsed(data.parsed);
      setRecipes(data.recipes);
      setSummary(summarize(data.recipes));
      setSearchVariations(data.variations ?? []);
      setSearchGenerated(data.generated);
      setSearchNoResults(Boolean(data.noResults));
      setSearchRelaxed(data.relaxedConstraints ?? []);
      setSearchError(data.error);
      setSearchActive(true);
      setResultKey((k) => k + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Search is unavailable right now.");
      setSearchActive(false);
    } finally {
      setLoading(false);
    }
  }

  function updateFilter<K extends keyof Filters>(key: K, value: Filters[K]) {
    setFilters((prev) => ({ ...prev, [key]: value }));
  }

  const filteredByRegion = useMemo(
    () =>
      filters.region
        ? recipes.filter((r) => (r.region ?? "").toLowerCase() === filters.region.toLowerCase())
        : recipes,
    [recipes, filters.region],
  );

  const grouped = useMemo(
    () => ({
      ready: filteredByRegion.filter((r) => r.match.category === "ready"),
      almost: filteredByRegion.filter((r) => r.match.category === "almost"),
      needs: filteredByRegion.filter((r) => r.match.category === "needs_shopping"),
    }),
    [filteredByRegion],
  );

  return (
    <PageLayout>
      <PageHeader
        eyebrow="Explore Recipes"
        title="Find your next meal"
        description="Ranked by how well each dish fits your pantry, diet, time and waste goals, with every score explained."
        actions={
          <>
            <Link href="/pantry">
              <Button variant="outline">
                <Refrigerator className="h-4 w-4 text-brand-deep" aria-hidden="true" /> My Pantry
              </Button>
            </Link>
            <Link href="/generate">
              <Button variant="warm">
                <Wand2 className="h-4 w-4 text-brand-deep" aria-hidden="true" /> Generate AI Recipe
              </Button>
            </Link>
          </>
        }
      />

      <Card>
        <CardContent className="space-y-4 p-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runSearch(query);
            }}
            className="flex flex-col gap-3 sm:flex-row"
          >
            <div className="relative flex-1">
              <Search className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted-soft" aria-hidden="true" />
              <Input
                className="pl-10"
                aria-label="Describe what you want to cook"
                placeholder="Try “eggs and tomato” or “vegetarian dinner under 20 minutes”"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <Button type="submit">Search naturally</Button>
          </form>
          <div className="flex flex-wrap gap-2">
            {SEARCH_SUGGESTIONS.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => void runSearch(suggestion)}
                className="cursor-pointer rounded-full border border-line-strong bg-ivory px-3 py-1.5 text-xs font-semibold text-ink-soft transition hover:border-brand/50 hover:bg-peach/40 hover:text-ink"
              >
                {suggestion}
              </button>
            ))}
          </div>
          <AnimatePresence mode="wait">
            {searchReply && (
              <motion.div
                key={searchReply}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="space-y-2.5 rounded-2xl bg-cream px-4 py-3"
              >
                {searchHeading && (
                  <p className="text-base font-extrabold text-ink">{searchHeading}</p>
                )}
                <p className="text-sm text-ink-soft">{searchReply}</p>
                {searchRelaxed.length > 0 && (
                  <p className="inline-flex items-center gap-1.5 rounded-xl bg-peach px-3 py-1.5 text-xs font-semibold text-spice">
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                    Relaxed {searchRelaxed.join(" and ")} — diet, allergy and cuisine rules still enforced.
                  </p>
                )}
                {searchParsed && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-muted">
                      Understood
                    </span>
                    <Badge variant="purple">{searchParsed.intent.replace(/_/g, " ")}</Badge>
                    {searchParsed.dish && <Badge variant="warning">dish: {searchParsed.dish}</Badge>}
                    {searchParsed.ingredients.map((i) => (
                      <Badge key={i} variant="success">
                        {i}
                      </Badge>
                    ))}
                    {searchParsed.excludedIngredients.map((i) => (
                      <Badge key={`ex-${i}`} variant="danger">
                        no {i}
                      </Badge>
                    ))}
                    {searchParsed.dietaryType && <Badge>{searchParsed.dietaryType.replace(/_/g, " ")}</Badge>}
                    {searchParsed.nutritionGoals.map((g) => (
                      <Badge key={g}>{g.replace(/_/g, " ")}</Badge>
                    ))}
                    {searchParsed.minProteinG != null && <Badge>≥{searchParsed.minProteinG}g protein</Badge>}
                    {searchParsed.maxCalories != null && <Badge>≤{searchParsed.maxCalories} kcal</Badge>}
                    {searchParsed.region && <Badge variant="info">{searchParsed.region.replace(/_/g, " ")}</Badge>}
                    {!searchParsed.region && searchParsed.cuisine && (
                      <Badge variant="info">{searchParsed.cuisine}</Badge>
                    )}
                    {searchParsed.mealType && <Badge>{searchParsed.mealType}</Badge>}
                    {searchParsed.maxCookingTime != null && <Badge>≤{searchParsed.maxCookingTime} min</Badge>}
                    {searchParsed.excludedEquipment.map((e) => (
                      <Badge key={`noeq-${e}`} variant="danger">
                        no {e}
                      </Badge>
                    ))}
                    {searchParsed.aiAssisted && <Badge variant="success">AI-assisted parse</Badge>}
                  </div>
                )}
                {searchVariations.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-muted">
                      Variations available
                    </span>
                    {searchVariations.map((v) => (
                      <Link
                        key={v.id}
                        href={`/recipes/${v.id}`}
                        className="rounded-full border border-line-strong bg-ivory px-2.5 py-1 text-[11px] font-semibold text-ink-soft transition hover:border-brand/50 hover:text-brand-deep"
                      >
                        {v.name}
                      </Link>
                    ))}
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <Label htmlFor="filter-sort">Sort by</Label>
            <Select id="filter-sort" value={filters.sort} onChange={(e) => updateFilter("sort", e.target.value)}>
              <option value="smart">Smart Match</option>
              <option value="fastest">Fastest</option>
              <option value="fewest_missing">Fewest Missing</option>
              <option value="pantry_use">Uses Most Pantry</option>
              <option value="waste">Waste Reduction</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="filter-cuisine">Cuisine</Label>
            <Select id="filter-cuisine" value={filters.cuisine} onChange={(e) => updateFilter("cuisine", e.target.value)}>
              <option value="">Any</option>
              {["indian", "italian", "mexican", "american", "asian", "mediterranean", "fusion"].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="filter-meal">Meal</Label>
            <Select id="filter-meal" value={filters.mealType} onChange={(e) => updateFilter("mealType", e.target.value)}>
              <option value="">Any</option>
              {["breakfast", "lunch", "dinner", "snack"].map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="filter-diet">Diet</Label>
            <Select id="filter-diet" value={filters.diet} onChange={(e) => updateFilter("diet", e.target.value)}>
              <option value="">My saved diet</option>
              <option value="vegetarian">Vegetarian</option>
              <option value="vegan">Vegan</option>
              <option value="eggetarian">Eggetarian</option>
              <option value="non_vegetarian">Non-vegetarian</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="filter-time">Max time (min)</Label>
            <Input
              id="filter-time"
              type="number"
              min={1}
              placeholder="e.g. 20"
              value={filters.maxTime}
              onChange={(e) => updateFilter("maxTime", e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="filter-difficulty">Difficulty</Label>
            <Select
              id="filter-difficulty"
              value={filters.difficulty}
              onChange={(e) => updateFilter("difficulty", e.target.value)}
            >
              <option value="">Any</option>
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="filter-coverage">Minimum match</Label>
            <Select
              id="filter-coverage"
              value={filters.minCoverage}
              onChange={(e) => updateFilter("minCoverage", e.target.value)}
            >
              <option value="">Any</option>
              <option value="1">100%</option>
              <option value="0.75">75% or more</option>
              <option value="0.5">50% or more</option>
            </Select>
          </div>
          <div className="flex items-end">
            <Button variant="sage" className="w-full" onClick={() => setFilters(DEFAULT_FILTERS)}>
              Reset filters
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-muted">
          Indian Regional:
        </span>
        {INDIAN_REGIONS.map((reg) => (
          <button
            key={reg.id || "all"}
            type="button"
            onClick={() => updateFilter("region", reg.id)}
            className={`cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition ${
              filters.region === reg.id
                ? "bg-brand text-white shadow-sm"
                : "border border-line-strong bg-ivory text-ink-soft hover:bg-peach/40"
            }`}
          >
            {reg.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        <Badge variant="success">Ready {grouped.ready.length}</Badge>
        <Badge variant="warning">Almost {grouped.almost.length}</Badge>
        <Badge variant="danger">Needs shopping {grouped.needs.length}</Badge>
        <Badge>Total {filteredByRegion.length}</Badge>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</div>
      )}

      {searchActive && searchError && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-peach-border bg-peach-soft px-4 py-3 text-sm text-spice">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="flex-1">{searchError}</span>
          <Button size="sm" variant="outline" onClick={() => void runSearch(query)}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Retry
          </Button>
        </div>
      )}

      {searchActive && searchGenerated && (
        <Card className="border-peach-border bg-gradient-to-br from-peach-soft/70 via-ivory to-sage/25">
          <CardContent className="space-y-4 p-5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="purple">
                <Sparkles className="mr-1 h-3 w-3" aria-hidden="true" /> AI Generated Recipe
              </Badge>
              <Badge variant="success">Diet-validated</Badge>
            </div>

            <div className="grid gap-4 sm:grid-cols-[200px_1fr]">
              <div className="h-40 overflow-hidden rounded-2xl border border-line bg-peach/25 sm:h-full">
                <RecipeImage
                  recipe={{
                    id: searchGenerated.recipeId,
                    name: searchGenerated.recipe.name,
                    description: searchGenerated.recipe.description,
                    cuisine: searchGenerated.recipe.cuisine,
                    image: searchGenerated.recipe.image ?? searchGenerated.image,
                    isAiGenerated: true,
                  }}
                  alt={searchGenerated.recipe.name}
                  loading="eager"
                  status={searchGenerated.imageStatus}
                  recipeId={searchGenerated.recipeId}
                  allowRetry
                  className="h-full w-full object-cover"
                />
              </div>

              <div className="min-w-0 space-y-3">
                <div>
                  <h3 className="text-xl font-extrabold text-ink">{searchGenerated.recipe.name}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-muted">
                    {searchGenerated.recipe.description}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2 text-xs font-semibold text-ink-soft">
                  <span className="inline-flex items-center gap-1 rounded-xl bg-cream px-2.5 py-1.5">
                    <Clock className="h-3.5 w-3.5 text-brand-deep" aria-hidden="true" />
                    {searchGenerated.recipe.totalTime} min
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-xl bg-cream px-2.5 py-1.5">
                    <Users className="h-3.5 w-3.5 text-brand-deep" aria-hidden="true" />
                    {searchGenerated.recipe.servings} servings
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-xl bg-cream px-2.5 py-1.5">
                    <Flame className="h-3.5 w-3.5 text-brand-deep" aria-hidden="true" />
                    {searchGenerated.nutrition.calories} kcal · P {searchGenerated.nutrition.protein}g · C{" "}
                    {searchGenerated.nutrition.carbs}g · F {searchGenerated.nutrition.fat}g
                  </span>
                  <span className="rounded-xl bg-cream px-2.5 py-1.5 capitalize">
                    {searchGenerated.recipe.cuisine}
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {searchGenerated.recipe.dietaryTags.map((tag) => (
                    <Badge key={tag} variant="success">
                      {tag}
                    </Badge>
                  ))}
                </div>

                <p className="rounded-xl bg-ivory px-3.5 py-2.5 text-xs text-ink-soft">
                  <strong className="text-ink">Why it was created: </strong>
                  {searchGenerated.recipe.whyCreated}
                </p>

                {searchGenerated.recipeId && (
                  <Link href={`/recipes/${searchGenerated.recipeId}`}>
                    <Button>
                      Open full recipe <Wand2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </Link>
                )}
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-muted">Ingredients</p>
                <ul className="mt-2 space-y-1 text-sm text-ink">
                  {searchGenerated.recipe.ingredients.map((ing, idx) => (
                    <li key={`${ing.name}-${idx}`} className="flex justify-between gap-2">
                      <span className="capitalize">
                        {ing.name}
                        {ing.optional ? " (optional)" : ""}
                      </span>
                      <span className="font-semibold text-brand-deep">
                        {ing.quantity} {ing.unit}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-muted">Instructions</p>
                <ol className="mt-2 space-y-1.5 text-sm text-ink">
                  {searchGenerated.recipe.instructions.map((step, idx) => (
                    <li key={idx} className="flex gap-2">
                      <span className="font-bold text-brand-deep">{idx + 1}.</span>
                      <span className="whitespace-pre-line">{step.replace(/^Step\s+\d+\s*—\s*/, "")}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {searchActive && searchNoResults ? (
        <EmptyState
          kind="recipe"
          title={searchParsed?.dish ? `No genuine match for "${searchParsed.dish}"` : "No recipes genuinely match"}
          description={
            searchError ??
            "SmartKitchen will not show you unrelated dishes. Refine your request, relax a constraint, or generate a new recipe."
          }
          illustration={
            <ChefPipMascot
              size="md"
              mood="wave"
              interactive={false}
              message="Nothing truly fits that request yet — want me to create it, or adjust a constraint?"
            />
          }
          actions={
            <>
              <Button onClick={() => void runSearch(query)}>
                <RefreshCw className="h-4 w-4" aria-hidden="true" /> Retry search
              </Button>
              <Link href="/generate">
                <Button variant="outline">
                  <Wand2 className="h-4 w-4 text-brand-deep" aria-hidden="true" /> Generate a recipe
                </Button>
              </Link>
            </>
          }
        />
      ) : loading ? (
        <LoadingAnimation
          label={searchActive ? "Understanding your request and matching recipes…" : "Matching recipes to your pantry…"}
          className="py-10"
        />
      ) : recipes.length === 0 ? (
        <EmptyState
          kind="recipe"
          title="No recipes fit those ingredients yet"
          description="Add a few more pantry ingredients, relax a filter, or let Chef Pip invent something new from what you have."
          illustration={
            <ChefPipMascot
              size="md"
              mood="wave"
              interactive={false}
              message="No exact matches yet! Relax a filter or let me generate something new."
            />
          }
          actions={
            <>
              <Link href="/pantry">
                <Button>
                  <Refrigerator className="h-4 w-4" aria-hidden="true" /> Add pantry ingredients
                </Button>
              </Link>
              <Link href="/generate">
                <Button variant="outline">
                  <Sparkles className="h-4 w-4 text-brand-deep" aria-hidden="true" /> Generate AI recipe
                </Button>
              </Link>
            </>
          }
        />
      ) : (
        <div className="space-y-10">
          {searchActive && recipes.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-muted">
                {searchParsed?.dish ? `Catalog matches for "${searchParsed.dish}"` : "From your recipe catalog"}
              </span>
              <Badge variant="success">Database recipes · {recipes.length}</Badge>
              {searchGenerated && <Badge variant="purple">+ 1 AI generated</Badge>}
            </div>
          )}
          {GROUPS.map((group) => {
            const list = grouped[group.key];
            if (!list.length) return null;
            return (
              <section key={group.key} aria-labelledby={`group-${group.key}`} className="space-y-4">
                <h2 id={`group-${group.key}`} className="text-lg font-extrabold text-ink">
                  {group.title}
                  <span className="ml-2 text-sm font-semibold text-muted">{list.length}</span>
                </h2>
                <StaggerGroup key={`${group.key}-${resultKey}`} className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {list.map((recipe) => (
                    <StaggerItem key={recipe.id} className="h-full">
                      <RecipeCard recipe={recipe} />
                    </StaggerItem>
                  ))}
                </StaggerGroup>
              </section>
            );
          })}
        </div>
      )}
    </PageLayout>
  );
}
