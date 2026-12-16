import { db } from "@/db";
import { aiRecipes, recipeIngredients, recipeInstructions, recipes } from "@/db/schema";
import { completeJson, generateRecipeForDish } from "@/lib/ai/llm";
import { withDetailedInstructions } from "@/lib/recipes/detailed-instructions";
import { isAiConfigured } from "@/lib/ai/config";
import { recipeImageModel } from "@/lib/ai/recipe-image-generator";
import { evaluateDietConstraints } from "@/lib/diet/rules";
import { evaluateHealthSuitability } from "@/lib/diet/health-rules";
import { estimateRecipeNutrition } from "@/lib/diet/nutrition";
import { canonicalizeIngredientName } from "@/lib/ingredients/normalize";
import { drizzleJobStore } from "@/lib/recipes/image-jobs";
import { matchRecipesForUser } from "@/lib/recipes/service";
import { RECIPE_IMAGE_PLACEHOLDER, verifiedImageForRecipe } from "@/lib/recipes/recipe-image-manifest";
import { getUserContext } from "@/lib/user";
import type { DietProfile, GeneratedRecipe, NutritionInfo, RankedRecipe } from "@/types";
import { eq, sql } from "drizzle-orm";
import {
  isKnownIngredient,
  parseSearchQuery,
  StructuredQuerySchema,
  type StructuredQuery,
} from "@/lib/search/query-parser";

export type DishMatchLevel = "exact" | "partial" | "none";

export interface SearchResultRecipe extends RankedRecipe {
  source: "database" | "ai_generated";
  relevance: number;
  dishMatch: DishMatchLevel;
  healthNotes: string[];
  healthCautions: string[];
}

export interface SearchOutcome {
  parsed: StructuredQuery;
  heading: string;
  reply: string;
  /** Constraints that had to be relaxed because nothing matched exactly. */
  relaxedConstraints: string[];
  recipes: SearchResultRecipe[];
  variations: Array<{ id: number; name: string }>;
  generated: {
    recipe: GeneratedRecipe;
    recipeId: number | null;
    image: string;
    imageStatus: string;
    nutrition: NutritionInfo;
  } | null;
  generationAvailable: boolean;
  noResults: boolean;
  error: string | null;
  counts: { scanned: number; matched: number };
}

const EXACT_DISH_RELEVANCE = 100;

/* ------------------------------------------------------------------ */
/* Stage 0 — parsing (deterministic first, AI refinement optional)     */
/* ------------------------------------------------------------------ */

const AI_QUERY_SCHEMA = StructuredQuerySchema.partial().extend({
  intent: StructuredQuerySchema.shape.intent.optional(),
});

/**
 * Refine the deterministic parse with the provider when one is configured.
 * The deterministic result always wins for hard constraints; the AI may only
 * fill gaps, and any ingredient it proposes must exist in the real vocabulary.
 */
export async function parseQueryWithAi(rawQuery: string): Promise<StructuredQuery> {
  const deterministic = parseSearchQuery(rawQuery);
  if (!isAiConfigured()) return deterministic;

  try {
    const content = await completeJson(
      [
        "You convert a cooking search request into strict JSON constraints.",
        "Keys: intent (one of specific_dish, ingredient_based, nutrition_based, cuisine_based, time_based, diet_restriction, equipment_based, combination, general),",
        "dish (the exact dish name requested, or null — NEVER a whole sentence), ingredients[] (only real food ingredients),",
        "excludedIngredients[], dietaryType, nutritionGoals[], minProteinG, maxCalories, cuisine, region, mealType,",
        "maxCookingTime, equipment[], excludedEquipment[], spiceLevel, sortBy.",
        "Use null/[] when unknown. Never invent ingredients that are not in the request.",
      ].join(" "),
      rawQuery,
    );
    if (!content) return deterministic;

    const parsedRaw = JSON.parse(content) as Record<string, unknown>;
    const refined = AI_QUERY_SCHEMA.safeParse(parsedRaw);
    if (!refined.success) return deterministic;
    const ai = refined.data;

    const safeIngredients = (ai.ingredients ?? []).filter(
      (candidate) => typeof candidate === "string" && isKnownIngredient(candidate),
    );

    return {
      ...deterministic,
      // Dish: prefer deterministic extraction; accept AI only if we found none.
      dish: deterministic.dish ?? (typeof ai.dish === "string" && ai.dish.length <= 60 ? ai.dish.toLowerCase() : null),
      ingredients: deterministic.ingredients.length
        ? deterministic.ingredients
        : safeIngredients.map((i) => canonicalizeIngredientName(i) || i).slice(0, 12),
      excludedIngredients: [
        ...new Set([...deterministic.excludedIngredients, ...(ai.excludedIngredients ?? [])]),
      ],
      dietaryType: deterministic.dietaryType ?? ai.dietaryType ?? null,
      nutritionGoals: [...new Set([...deterministic.nutritionGoals, ...(ai.nutritionGoals ?? [])])],
      minProteinG: deterministic.minProteinG ?? ai.minProteinG ?? null,
      maxCalories: deterministic.maxCalories ?? ai.maxCalories ?? null,
      cuisine: deterministic.cuisine ?? ai.cuisine ?? null,
      region: deterministic.region ?? ai.region ?? null,
      mealType: deterministic.mealType ?? ai.mealType ?? null,
      maxCookingTime: deterministic.maxCookingTime ?? ai.maxCookingTime ?? null,
      equipment: [...new Set([...deterministic.equipment, ...(ai.equipment ?? [])])],
      excludedEquipment: [...new Set([...deterministic.excludedEquipment, ...(ai.excludedEquipment ?? [])])],
      spiceLevel: deterministic.spiceLevel ?? ai.spiceLevel ?? null,
      sortBy: deterministic.sortBy,
      aiAssisted: true,
    };
  } catch (error) {
    console.error("AI query refinement failed, using deterministic parse:", error instanceof Error ? error.message : error);
    return deterministic;
  }
}

/* ------------------------------------------------------------------ */
/* Stage 1 — PostgreSQL full-text retrieval                            */
/* ------------------------------------------------------------------ */

/** Full-text search over recipe name + description for a dish phrase. */
export async function fullTextSearchRecipes(term: string, limit = 40): Promise<Array<{ id: number; rank: number }>> {
  const cleaned = term.trim();
  if (!cleaned) return [];
  try {
    const rows = await db.execute<{ id: number; rank: number }>(sql`
      SELECT id,
             ts_rank(to_tsvector('simple', coalesce(name,'') || ' ' || coalesce(description,'')),
                     plainto_tsquery('simple', ${cleaned})) AS rank
      FROM recipes
      WHERE to_tsvector('simple', coalesce(name,'') || ' ' || coalesce(description,'') || ' ' || coalesce(region,'') || ' ' || coalesce(cuisine,''))
            @@ plainto_tsquery('simple', ${cleaned})
         OR lower(name) LIKE '%' || lower(${cleaned}) || '%'
      ORDER BY rank DESC, id ASC
      LIMIT ${limit}
    `);
    return rows.rows.map((row) => ({ id: Number(row.id), rank: Number(row.rank) }));
  } catch (error) {
    console.error("Full-text recipe search failed:", error instanceof Error ? error.message : error);
    return [];
  }
}

/* ------------------------------------------------------------------ */
/* Relevance scoring                                                   */
/* ------------------------------------------------------------------ */

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2);
}

export function scoreDishRelevance(
  dish: string | null,
  recipe: { name: string; description: string },
): { relevance: number; match: DishMatchLevel } {
  if (!dish) return { relevance: 0, match: "none" };
  const name = recipe.name.toLowerCase();
  const target = dish.toLowerCase();

  if (name === target) return { relevance: EXACT_DISH_RELEVANCE, match: "exact" };
  if (name.includes(target) || target.includes(name)) {
    return { relevance: 78, match: "exact" };
  }

  const dishTokens = tokenize(target);
  const nameTokens = new Set(tokenize(recipe.name));
  const descTokens = new Set(tokenize(recipe.description));
  const inName = dishTokens.filter((t) => nameTokens.has(t)).length;
  const inDesc = dishTokens.filter((t) => descTokens.has(t)).length;

  if (dishTokens.length > 0 && inName === dishTokens.length) {
    return { relevance: 70, match: "partial" };
  }
  if (inName > 0) {
    const ratio = inName / dishTokens.length;
    // Sharing a substantive dish token (e.g. "paneer") is a genuine partial match.
    return { relevance: Math.round(30 + ratio * 35), match: "partial" };
  }
  if (inDesc > 0) {
    return { relevance: Math.round(12 + (inDesc / Math.max(dishTokens.length, 1)) * 18), match: "none" };
  }
  return { relevance: 0, match: "none" };
}

function scoreIngredientFit(requested: string[], recipeIngredients: Array<{ canonicalName: string }>): number {
  if (requested.length === 0) return 0;
  const have = new Set(recipeIngredients.map((i) => i.canonicalName.toLowerCase()));
  const hits = requested.filter((r) => have.has(r.toLowerCase())).length;
  return Math.round((hits / requested.length) * 40);
}

/* ------------------------------------------------------------------ */
/* Stage 2 — generate a specific requested dish when the catalog lacks it
/* ------------------------------------------------------------------ */

async function persistGeneratedDish(recipe: GeneratedRecipe, userId: number): Promise<number | null> {
  try {
    // Duplicate detection: reuse an existing row with the same identity.
    const [duplicate] = await db
      .select({ id: recipes.id })
      .from(recipes)
      .where(sql`lower(${recipes.name}) = lower(${recipe.name})`)
      .limit(1);
    if (duplicate) return duplicate.id;

    const [created] = await db
      .insert(recipes)
      .values({
        name: recipe.name,
        description: recipe.description,
        cuisine: recipe.cuisine,
        region: recipe.region ?? null,
        mealType: recipe.mealType,
        difficulty: recipe.difficulty,
        preparationTime: recipe.preparationTime,
        cookingTime: recipe.cookingTime,
        totalTime: recipe.totalTime,
        servings: recipe.servings,
        dietaryTags: [...recipe.dietaryTags, "ai-generated"],
        allergens: [],
        equipment: recipe.equipment,
        // A real photo is produced by the image job; until then, neutral art.
        image: verifiedImageForRecipe(recipe.name) ?? RECIPE_IMAGE_PLACEHOLDER,
        nutrition: {
          calories: recipe.nutrition?.calories,
          protein: recipe.nutrition?.protein,
          carbs: recipe.nutrition?.carbs,
          fat: recipe.nutrition?.fat,
          fiber: recipe.nutrition?.fiber,
          sugar: recipe.nutrition?.sugar,
          sodium: recipe.nutrition?.sodium,
        },
        spiceLevel: 1,
        isAiGenerated: true,
        popularity: 10,
      })
      .returning();

    if (!created) return null;

    for (const ing of recipe.ingredients) {
      await db.insert(recipeIngredients).values({
        recipeId: created.id,
        name: ing.name,
        canonicalName: ing.canonicalName,
        quantity: ing.quantity,
        unit: ing.unit,
        optional: ing.optional,
      });
    }
    for (let i = 0; i < recipe.instructions.length; i++) {
      await db.insert(recipeInstructions).values({
        recipeId: created.id,
        stepNumber: i + 1,
        instruction: recipe.instructions[i],
      });
    }
    await db.insert(aiRecipes).values({
      userId,
      recipeId: created.id,
      prompt: `Natural-language search: ${recipe.name}`,
      generatedData: recipe,
    });
    await drizzleJobStore.ensureJob(created.id, recipeImageModel()).catch(() => null);
    return created.id;
  } catch (error) {
    console.error("Failed to persist generated dish:", error instanceof Error ? error.message : error);
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Headings & replies                                                  */
/* ------------------------------------------------------------------ */

export function buildSearchHeading(parsed: StructuredQuery, matchedCount: number, hasGenerated: boolean): string {
  if (parsed.intent === "specific_dish" && parsed.dish) {
    if (hasGenerated) return `Here is your ${parsed.dish} recipe.`;
    if (matchedCount === 0) return `No ${parsed.dish} recipe matched your constraints.`;
    return `Here are ${parsed.dish} recipes for you.`;
  }
  if (parsed.intent === "ingredient_based") return "Here's what you can cook with your ingredients.";
  if (parsed.intent === "nutrition_based") return "Meals matching your nutrition goals.";
  if (parsed.intent === "cuisine_based") return `${titleCase(parsed.region ?? parsed.cuisine ?? "Regional")} recipes for you.`;
  if (parsed.intent === "time_based") return "Quick meals you can prepare.";
  if (parsed.intent === "diet_restriction") return "Recipes that respect your dietary restrictions.";
  if (parsed.intent === "equipment_based") return "Recipes for the equipment you have.";
  if (parsed.intent === "combination") return "Recipes matching every constraint you gave.";
  return matchedCount > 0 ? "Recipes for you." : "No matching recipes yet.";
}

function titleCase(value: string): string {
  return value
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export function buildSearchReply(
  parsed: StructuredQuery,
  matchedCount: number,
  hasGenerated: boolean,
  relaxed: string[] = [],
): string {
  const understood: string[] = [];
  if (parsed.dish) understood.push(`dish: ${parsed.dish}`);
  if (parsed.ingredients.length) understood.push(`ingredients: ${parsed.ingredients.join(", ")}`);
  if (parsed.excludedIngredients.length) understood.push(`excludes: ${parsed.excludedIngredients.join(", ")}`);
  if (parsed.dietaryType) understood.push(`diet: ${parsed.dietaryType.replace(/_/g, " ")}`);
  if (parsed.nutritionGoals.length) understood.push(`goals: ${parsed.nutritionGoals.map((g) => g.replace(/_/g, " ")).join(", ")}`);
  if (parsed.minProteinG) understood.push(`≥${parsed.minProteinG}g protein`);
  if (parsed.maxCalories) understood.push(`≤${parsed.maxCalories} kcal`);
  if (parsed.region) understood.push(`region: ${titleCase(parsed.region)}`);
  else if (parsed.cuisine) understood.push(`cuisine: ${titleCase(parsed.cuisine)}`);
  if (parsed.mealType) understood.push(`meal: ${parsed.mealType}`);
  if (parsed.maxCookingTime) understood.push(`under ${parsed.maxCookingTime} min`);
  if (parsed.excludedEquipment.length) understood.push(`without ${parsed.excludedEquipment.join(", ")}`);
  if (parsed.equipment.length) understood.push(`using ${parsed.equipment.join(", ")}`);

  const prefix = `I understood → ${understood.length ? understood.join(" · ") : "a general recipe request"}.`;

  if (hasGenerated) {
    return `${prefix} I couldn't find a suitable ${parsed.dish ?? "match"} in the catalog, so I generated a new recipe for you.`;
  }
  if (matchedCount === 0) {
    return `${prefix} No recipes genuinely match those constraints — I won't show you unrelated dishes. Try relaxing a filter, or generate a new recipe.`;
  }
  if (relaxed.length > 0) {
    return `${prefix} Nothing matched exactly, so I relaxed ${relaxed.join(" and ")}. ${matchedCount} close match${matchedCount === 1 ? "" : "es"} below — diet, allergy and cuisine rules were never relaxed.`;
  }
  return `${prefix} ${matchedCount} relevant recipe${matchedCount === 1 ? "" : "s"} ranked by the SmartKitchen engine.`;
}

/* ------------------------------------------------------------------ */
/* Stage 3 — hybrid search                                             */
/* ------------------------------------------------------------------ */

export interface RunSearchOptions {
  allowGeneration?: boolean;
  limit?: number;
}

export async function runRecipeSearch(rawQuery: string, options?: RunSearchOptions): Promise<SearchOutcome> {
  const parsed = await parseQueryWithAi(rawQuery);
  const allowGeneration = options?.allowGeneration ?? true;
  const generationAvailable = isAiConfigured();

  const ctx = await getUserContext();

  // SmartKitchen pantry-aware scores for the whole catalog (existing engine intact).
  const ranked: RankedRecipe[] = await matchRecipesForUser({ sort: "smart" });
  const scanned = ranked.length;

  const allergies = [...(ctx.preferences?.allergies ?? []), ...(ctx.preferences?.intolerances ?? [])].map((a) =>
    canonicalizeIngredientName(a) || a.toLowerCase(),
  );
  const excluded = new Set(
    [...parsed.excludedIngredients, ...allergies].map((e) => canonicalizeIngredientName(e) || e.toLowerCase()),
  );

  // Query-level diet profile (query constraints + saved specialized diets).
  const savedProfile: DietProfile = ctx.preferences?.dietPreferences
    ? {
        dietaryTypes: ctx.preferences.dietPreferences.dietaryTypes ?? ["none"],
        nutritionGoals: ctx.preferences.dietPreferences.nutritionGoals ?? [],
        specialized: ctx.preferences.dietPreferences.specialized ?? [],
        additional: ctx.preferences.dietPreferences.additional ?? [],
      }
    : { dietaryTypes: ["none"], nutritionGoals: [], specialized: [], additional: [] };

  const queryProfile: DietProfile = {
    dietaryTypes: parsed.dietaryType ? [parsed.dietaryType] : savedProfile.dietaryTypes,
    nutritionGoals: parsed.nutritionGoals.length ? parsed.nutritionGoals : savedProfile.nutritionGoals,
    specialized: [
      ...new Set([
        ...savedProfile.specialized,
        ...parsed.nutritionGoals.filter((g) => ["keto", "gluten_free", "dairy_free", "mediterranean"].includes(g)),
      ]),
    ],
    additional: savedProfile.additional,
  };

  const healthConditions = ctx.preferences?.healthConditions ?? [];

  // Stage 1: PostgreSQL full-text candidates for the requested dish.
  const ftsBoost = new Map<number, number>();
  if (parsed.dish) {
    const fts = await fullTextSearchRecipes(parsed.dish, 40);
    fts.forEach((row, index) => ftsBoost.set(row.id, Math.max(0, 20 - index * 0.4) + row.rank * 12));
  }

  interface RelaxFlags {
    ignoreTime: boolean;
    ignoreMeal: boolean;
  }

  function collect(relax: RelaxFlags): SearchResultRecipe[] {
    const collected: SearchResultRecipe[] = [];

    for (const recipe of ranked) {
      const ingredientCanonicals = recipe.ingredients.map((i) => i.canonicalName.toLowerCase());

      // Hard filter: allergies & explicit exclusions always win (never relaxed).
      if (ingredientCanonicals.some((i) => excluded.has(i))) continue;

      const nutrition = estimateRecipeNutrition({
        calories: recipe.nutrition?.calories,
        protein: recipe.nutrition?.protein,
        carbs: recipe.nutrition?.carbs,
        fat: recipe.nutrition?.fat,
        ingredients: recipe.ingredients.map((i) => ({ canonicalName: i.canonicalName })),
        dietaryTags: recipe.dietaryTags,
      });
      if (recipe.nutrition?.sodium != null) nutrition.sodium = recipe.nutrition.sodium;

      // Hard filter: diet, specialized diets, dislikes (never relaxed).
      const dietCheck = evaluateDietConstraints(
        {
          dietaryTags: recipe.dietaryTags,
          allergens: recipe.allergens,
          ingredients: recipe.ingredients.map((i) => ({
            canonicalName: i.canonicalName,
            optional: i.optional,
          })),
          nutrition,
          totalTime: recipe.totalTime,
        },
        queryProfile,
        { allergies, dislikedIngredients: ctx.preferences?.dislikedIngredients ?? [] },
      );
      if (!dietCheck.passed) continue;

      // Hard filters: cuisine/region, macros, equipment, spice (never relaxed).
      if (parsed.cuisine && recipe.cuisine.toLowerCase() !== parsed.cuisine.toLowerCase() && !parsed.region) continue;
      if (parsed.region) {
        const recipeRegion = (recipe.region ?? "").toLowerCase();
        const regionAliases: Record<string, string[]> = {
          south_indian: ["karnataka", "andhra", "telangana", "tamil", "kerala", "south_indian"],
          north_indian: ["punjabi", "north_indian", "rajasthani", "gujarati"],
        };
        const allowed = regionAliases[parsed.region] ?? [parsed.region];
        if (!allowed.includes(recipeRegion)) continue;
      }
      if (parsed.minProteinG && nutrition.protein < parsed.minProteinG) continue;
      if (parsed.maxCalories && nutrition.calories > parsed.maxCalories) continue;
      if (parsed.spiceLevel != null && recipe.spiceLevel > parsed.spiceLevel) continue;

      const recipeEquipment = recipe.equipment.map((e) => e.toLowerCase());
      if (parsed.excludedEquipment.some((bad) => recipeEquipment.includes(bad.toLowerCase()))) continue;
      if (parsed.equipment.length && !parsed.equipment.some((good) => recipeEquipment.includes(good.toLowerCase()))) continue;

      // Soft filters: meal type and cooking time may be relaxed when nothing matches.
      if (!relax.ignoreMeal && parsed.mealType && parsed.mealType !== "any") {
        if (recipe.mealType.toLowerCase() !== parsed.mealType) continue;
      }
      if (!relax.ignoreTime && parsed.maxCookingTime && recipe.totalTime > parsed.maxCookingTime) continue;

      const { relevance: dishRelevance, match } = scoreDishRelevance(parsed.dish, recipe);

      // For a specific dish request, never pad the results with unrelated dishes.
      if (parsed.dish && match === "none" && dishRelevance < 25) continue;

      const ingredientFit = scoreIngredientFit(parsed.ingredients, recipe.ingredients);
      const health = evaluateHealthSuitability(
        { spiceLevel: recipe.spiceLevel, nutrition, ingredients: recipe.ingredients },
        healthConditions,
      );

      let relevance = dishRelevance + ingredientFit + (ftsBoost.get(recipe.id) ?? 0);
      if (parsed.cuisine && recipe.cuisine.toLowerCase() === parsed.cuisine.toLowerCase()) relevance += 10;
      if (parsed.region && (recipe.region ?? "").toLowerCase() === parsed.region) relevance += 12;
      if (parsed.mealType && recipe.mealType.toLowerCase() === parsed.mealType) relevance += 8;
      if (parsed.maxCookingTime && recipe.totalTime <= parsed.maxCookingTime) relevance += 6;
      if (relax.ignoreTime && parsed.maxCookingTime) relevance -= 6;
      relevance += health.scoreBonus * 20;

      collected.push({
        ...recipe,
        nutrition: { ...recipe.nutrition, ...nutrition },
        source: "database",
        relevance: Math.round(relevance * 10) / 10,
        dishMatch: match,
        healthNotes: health.notes,
        healthCautions: health.cautions,
      });
    }

    return collected;
  }

  // Try the exact constraints first; only relax the softest ones (time, then meal)
  // when nothing genuinely matches — and always disclose what was relaxed.
  const relaxed: string[] = [];
  let results = collect({ ignoreTime: false, ignoreMeal: false });

  if (results.length === 0 && parsed.maxCookingTime) {
    const wider = collect({ ignoreTime: true, ignoreMeal: false });
    if (wider.length > 0) {
      results = wider;
      relaxed.push(`the ${parsed.maxCookingTime}-minute limit`);
    }
  }
  if (results.length === 0 && parsed.mealType) {
    const wider = collect({ ignoreTime: Boolean(parsed.maxCookingTime), ignoreMeal: true });
    if (wider.length > 0) {
      results = wider;
      relaxed.push(`${parsed.mealType} meal type`);
    }
  }

  // Stage 3: ranking. Exact dish matches always lead; then relevance blended
  // with the existing SmartKitchen score so pantry fit still matters.
  const isDishIntent = parsed.intent === "specific_dish";
  results.sort((a, b) => {
    const aExact = a.dishMatch === "exact" ? 1 : 0;
    const bExact = b.dishMatch === "exact" ? 1 : 0;
    if (aExact !== bExact) return bExact - aExact;
    if (isDishIntent) {
      if (b.relevance !== a.relevance) return b.relevance - a.relevance;
      return b.match.score - a.match.score;
    }
    const aBlend = a.match.score * 0.6 + Math.min(a.relevance, 60) * 0.4;
    const bBlend = b.match.score * 0.6 + Math.min(b.relevance, 60) * 0.4;
    return bBlend - aBlend;
  });

  const cap = options?.limit ?? (isDishIntent ? 6 : 12);
  const trimmed = results.slice(0, cap);

  // Stage 2: generate the requested dish when the catalog has no EXACT match.
  // Loosely related dishes (e.g. chicken curries for "chicken biryani") are kept
  // as alternatives but must not stand in for the dish the user actually asked for.
  const hasExactDishMatch = results.some((r) => r.dishMatch === "exact");
  const needsGeneration =
    allowGeneration && isDishIntent && Boolean(parsed.dish) && !hasExactDishMatch;

  let generated: SearchOutcome["generated"] = null;
  let generationError: string | null = null;

  if (needsGeneration && parsed.dish) {
    if (!generationAvailable) {
      generationError =
        "Recipe generation needs an AI provider key (OPENAI_API_KEY) on the server. Showing only genuine catalog matches.";
    } else {
      const outcome = await generateRecipeForDish({
        dish: parsed.dish,
        cuisine: parsed.cuisine,
        region: parsed.region,
        mealType: parsed.mealType,
        maxCookingTime: parsed.maxCookingTime,
        servings: ctx.preferences?.householdSize ?? 2,
        dietaryType: parsed.dietaryType,
        nutritionGoals: parsed.nutritionGoals,
        excludedIngredients: parsed.excludedIngredients,
        allergies,
        dietProfile: queryProfile,
        notes: parsed.rawQuery,
      });

      if (outcome) {
        // Very specific, validated step-by-step method (falls back to the original
        // steps); the same recipe is both saved and shown so they never differ.
        const detailedRecipe = await withDetailedInstructions(outcome.recipe);
        const recipeId = await persistGeneratedDish(detailedRecipe, ctx.user.id);
        generated = {
          recipe: detailedRecipe,
          recipeId,
          image: detailedRecipe.image ?? verifiedImageForRecipe(detailedRecipe.name) ?? RECIPE_IMAGE_PLACEHOLDER,
          imageStatus: "pending",
          nutrition: outcome.validation.nutrition,
        };
      } else {
        generationError =
          "The AI provider could not produce a valid recipe for that dish. Your query is preserved — refine it or retry.";
      }
    }
  }

  const variations = parsed.dishVariants.length
    ? results
        .filter((r) => parsed.dishVariants.includes(r.name.toLowerCase()))
        .slice(0, 5)
        .map((r) => ({ id: r.id, name: r.name }))
    : [];

  const matchedCount = trimmed.length;
  const heading = buildSearchHeading(parsed, matchedCount, Boolean(generated));
  const reply = generationError
    ? `${buildSearchReply(parsed, matchedCount, false, relaxed)} ${generationError}`
    : buildSearchReply(parsed, matchedCount, Boolean(generated), relaxed);

  return {
    parsed,
    heading,
    reply,
    relaxedConstraints: relaxed,
    recipes: trimmed,
    variations,
    generated,
    generationAvailable,
    noResults: matchedCount === 0 && !generated,
    error: generationError,
    counts: { scanned, matched: results.length },
  };
}
