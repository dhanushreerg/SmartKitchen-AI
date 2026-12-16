import {
  areUnitsCompatible,
  convertQuantity,
} from "@/lib/ingredients/normalize";
import { clamp, daysUntil } from "@/lib/utils";
import {
  evaluateDietConstraints,
  calculateDietSuitabilityScore,
  specializedDietNotes,
  type DietEvaluableRecipe,
} from "@/lib/diet/rules";
import { estimateRecipeNutrition } from "@/lib/diet/nutrition";
import {
  DEFAULT_SCORE_WEIGHTS,
  type DietProfile,
  type MatchResult,
  type NutritionInfo,
  type RecipeIngredientMatch,
  type ScoreBreakdown,
  type ScoreWeights,
  type UserPreferencesInput,
} from "@/types";

export interface EnginePantryItem {
  canonicalName: string;
  name: string;
  quantity: number;
  unit: string;
  expiryDate?: string | null;
  category?: string;
}

export interface EngineRecipeIngredient {
  canonicalName: string;
  name: string;
  quantity: number;
  unit: string;
  optional: boolean;
}

export interface EngineRecipe {
  id: number;
  name: string;
  cuisine: string;
  mealType: string;
  difficulty: string;
  totalTime: number;
  dietaryTags: string[];
  allergens: string[];
  equipment: string[];
  spiceLevel?: number;
  nutrition?: NutritionInfo | null;
  ingredients: EngineRecipeIngredient[];
}

export interface MatchOptions {
  preferences?: UserPreferencesInput;
  weights?: Partial<ScoreWeights>;
  maxTimeOverride?: number | null;
  cuisineFilter?: string | null;
  mealTypeFilter?: string | null;
  dietFilter?: string | null;
  interactionBoosts?: Record<number, number>;
  dietProfile?: DietProfile;
}

function mergeWeights(partial?: Partial<ScoreWeights>): ScoreWeights {
  return { ...DEFAULT_SCORE_WEIGHTS, ...partial };
}

function pantryMap(pantry: EnginePantryItem[]): Map<string, EnginePantryItem> {
  const map = new Map<string, EnginePantryItem>();
  for (const item of pantry) {
    const key = item.canonicalName;
    const existing = map.get(key);
    if (!existing) {
      map.set(key, { ...item });
    } else {
      const converted = convertQuantity(item.quantity, item.unit, existing.unit);
      if (converted != null) {
        existing.quantity += converted;
      } else {
        existing.quantity += item.quantity;
      }
      if (item.expiryDate) {
        if (
          !existing.expiryDate ||
          new Date(item.expiryDate) < new Date(existing.expiryDate)
        ) {
          existing.expiryDate = item.expiryDate;
        }
      }
    }
  }
  return map;
}

export function calculateQuantityCoverage(
  required: number,
  requiredUnit: string,
  available: number,
  availableUnit: string,
): { ratio: number; availableInRequiredUnit: number } {
  if (required <= 0) return { ratio: 1, availableInRequiredUnit: available };

  let availableInRequiredUnit = available;
  if (areUnitsCompatible(requiredUnit, availableUnit)) {
    const converted = convertQuantity(available, availableUnit, requiredUnit);
    if (converted != null) availableInRequiredUnit = converted;
  }

  const ratio = clamp(availableInRequiredUnit / required);
  return { ratio, availableInRequiredUnit };
}

export function matchIngredientStatuses(
  recipeIngredients: EngineRecipeIngredient[],
  pantry: EnginePantryItem[],
): {
  available: RecipeIngredientMatch[];
  partial: RecipeIngredientMatch[];
  missing: RecipeIngredientMatch[];
  optionalMissing: RecipeIngredientMatch[];
} {
  const map = pantryMap(pantry);
  const available: RecipeIngredientMatch[] = [];
  const partial: RecipeIngredientMatch[] = [];
  const missing: RecipeIngredientMatch[] = [];
  const optionalMissing: RecipeIngredientMatch[] = [];

  for (const ing of recipeIngredients) {
    const pantryItem = map.get(ing.canonicalName);
    if (!pantryItem) {
      const entry: RecipeIngredientMatch = {
        name: ing.name,
        canonicalName: ing.canonicalName,
        requiredQuantity: ing.quantity,
        requiredUnit: ing.unit,
        availableQuantity: 0,
        availableUnit: ing.unit,
        status: "missing",
        optional: ing.optional,
        ratio: 0,
      };
      if (ing.optional) optionalMissing.push(entry);
      else missing.push(entry);
      continue;
    }

    const { ratio, availableInRequiredUnit } = calculateQuantityCoverage(
      ing.quantity,
      ing.unit,
      pantryItem.quantity,
      pantryItem.unit,
    );

    const entry: RecipeIngredientMatch = {
      name: ing.name,
      canonicalName: ing.canonicalName,
      requiredQuantity: ing.quantity,
      requiredUnit: ing.unit,
      availableQuantity: availableInRequiredUnit,
      availableUnit: ing.unit,
      status: ratio >= 0.99 ? "available" : ratio > 0 ? "partial" : "missing",
      optional: ing.optional,
      ratio,
    };

    if (entry.status === "available") available.push(entry);
    else if (entry.status === "partial") {
      if (ing.optional) optionalMissing.push(entry);
      else partial.push(entry);
    } else if (ing.optional) optionalMissing.push(entry);
    else missing.push(entry);
  }

  return { available, partial, missing, optionalMissing };
}

export function calculateIngredientCoverage(
  available: RecipeIngredientMatch[],
  partial: RecipeIngredientMatch[],
  missing: RecipeIngredientMatch[],
  requiredCount: number,
): number {
  if (requiredCount <= 0) return 1;
  // Partial ingredients count proportionally by quantity ratio
  const partialCredit = partial.reduce((sum, p) => sum + p.ratio * 0.7, 0);
  return clamp((available.length + partialCredit) / requiredCount);
}

export function calculateQuantityAwareCoverage(
  available: RecipeIngredientMatch[],
  partial: RecipeIngredientMatch[],
  required: EngineRecipeIngredient[],
): number {
  const requiredOnly = required.filter((r) => !r.optional);
  if (requiredOnly.length === 0) return 1;
  const all = [...available, ...partial].filter((i) => !i.optional);
  const totalRatio = requiredOnly.reduce((sum, req) => {
    const match = all.find((a) => a.canonicalName === req.canonicalName);
    return sum + (match?.ratio ?? 0);
  }, 0);
  return clamp(totalRatio / requiredOnly.length);
}

export function calculatePantryUtilization(
  recipeIngredients: EngineRecipeIngredient[],
  pantry: EnginePantryItem[],
): number {
  if (pantry.length === 0) return 0;
  const recipeSet = new Set(recipeIngredients.map((i) => i.canonicalName));
  const used = pantry.filter((p) => recipeSet.has(p.canonicalName)).length;
  return clamp(used / pantry.length);
}

export function calculateMissingIngredientPenalty(
  missingCount: number,
  requiredCount: number,
  partialCount: number,
): number {
  if (requiredCount <= 0) return 1;
  const penalty = (missingCount + partialCount * 0.35) / requiredCount;
  return clamp(1 - penalty);
}

export function calculateTimeScore(
  totalTime: number,
  maxTime: number,
  skill?: string,
): number {
  if (totalTime <= 0) return 1;
  if (totalTime <= maxTime) {
    // Prefer faster recipes slightly within the budget
    const ratio = totalTime / Math.max(maxTime, 1);
    return clamp(1 - ratio * 0.25);
  }
  // Over time budget
  const over = (totalTime - maxTime) / Math.max(maxTime, 1);
  let score = clamp(1 - over);
  if (skill === "beginner" && totalTime > 45) score *= 0.85;
  return score;
}

export function calculatePreferenceScore(
  recipe: EngineRecipe,
  preferences?: UserPreferencesInput,
  filters?: {
    cuisineFilter?: string | null;
    mealTypeFilter?: string | null;
    dietFilter?: string | null;
  },
  dietProfile?: DietProfile,
): { score: number; hits: string[]; dietWhy: string[]; dietSuitability: number } {
  if (!preferences && !filters) return { score: 0.7, hits: [], dietWhy: [], dietSuitability: 0.7 };
  const hits: string[] = [];
  let points = 0;
  let total = 0;

  const diet = filters?.dietFilter || preferences?.diet || "no_preference";
  if (diet && diet !== "no_preference") {
    total += 1;
    const tags = recipe.dietaryTags.map((t) => t.toLowerCase());
    if (diet === "vegetarian" && tags.includes("vegetarian")) {
      points += 1;
      hits.push("vegetarian");
    } else if (diet === "vegan" && tags.includes("vegan")) {
      points += 1;
      hits.push("vegan");
    } else if (diet === "eggetarian" && (tags.includes("vegetarian") || tags.includes("eggetarian") || tags.includes("contains-egg"))) {
      points += 1;
      hits.push("eggetarian-friendly");
    } else if (diet === "non_vegetarian") {
      points += 0.7;
      hits.push("no diet restriction");
    } else if (diet === "vegetarian" && tags.includes("vegan")) {
      points += 1;
      hits.push("vegan");
    } else {
      // mismatch
      points += 0;
    }
  }

  const cuisines = [
    ...(preferences?.cuisinePreferences ?? []),
    ...(filters?.cuisineFilter ? [filters.cuisineFilter] : []),
  ].map((c) => c.toLowerCase());
  if (cuisines.length > 0) {
    total += 1;
    if (cuisines.includes(recipe.cuisine.toLowerCase())) {
      points += 1;
      hits.push(recipe.cuisine);
    }
  }

  const meal = filters?.mealTypeFilter || preferences?.preferredMeal;
  if (meal && meal !== "any") {
    total += 1;
    if (recipe.mealType.toLowerCase() === meal.toLowerCase()) {
      points += 1;
      hits.push(recipe.mealType);
    }
  }

  if (preferences?.cookingSkill) {
    total += 0.5;
    const difficultyOrder = { easy: 1, medium: 2, hard: 3 };
    const skillOrder = { beginner: 1, intermediate: 2, advanced: 3 };
    const d = difficultyOrder[recipe.difficulty as keyof typeof difficultyOrder] ?? 2;
    const s = skillOrder[preferences.cookingSkill] ?? 2;
    if (d <= s) {
      points += 0.5;
      hits.push(`${recipe.difficulty} difficulty`);
    }
  }

  if (preferences?.equipment && preferences.equipment.length > 0) {
    total += 0.5;
    const hasAll = recipe.equipment.every((e) =>
      preferences.equipment!.map((x) => x.toLowerCase()).includes(e.toLowerCase()),
    );
    if (hasAll || recipe.equipment.length === 0) {
      points += 0.5;
      hits.push("equipment available");
    }
  }

  // Allergies hard-filter contribution (soft score here; hard filter elsewhere)
  if (preferences?.allergies && preferences.allergies.length > 0) {
    total += 1;
    const allergyHit = recipe.allergens.some((a) =>
      preferences.allergies!.map((x) => x.toLowerCase()).includes(a.toLowerCase()),
    );
    if (!allergyHit) {
      points += 1;
    }
  }

  if (preferences?.dislikedIngredients && preferences.dislikedIngredients.length > 0) {
    total += 0.5;
    const disliked = new Set(preferences.dislikedIngredients.map((d) => d.toLowerCase()));
    const hasDisliked = recipe.ingredients.some((i) => disliked.has(i.canonicalName));
    if (!hasDisliked) points += 0.5;
  }

  // Diet profile soft suitability (goals, specialized, additional preferences)
  let dietWhy: string[] = [];
  let dietSuitability = 0.7;
  if (dietProfile) {
    const nutrition = getRecipeNutrition(recipe);
    const dietResult = calculateDietSuitabilityScore(
      { ...recipe, nutrition },
      dietProfile,
    );
    dietSuitability = dietResult.score;
    dietWhy = dietResult.why;
    total += dietWhy.length >= 0 ? 1 : 0;
    points += dietResult.score;
    for (const w of dietWhy) {
      if (!hits.includes(w)) hits.push(w);
    }

    const specNotes = specializedDietNotes({ ...recipe, nutrition }, dietProfile);
    for (const n of specNotes.notes) {
      if (!dietWhy.includes(n)) dietWhy.push(n);
    }
  }

  if (total === 0) return { score: 0.7, hits, dietWhy, dietSuitability };
  return { score: clamp(points / total), hits, dietWhy, dietSuitability };
}

export function getRecipeNutrition(recipe: EngineRecipe): NutritionInfo {
  if (recipe.nutrition) return recipe.nutrition;
  const n = recipe.nutrition as NutritionInfo | undefined;
  return estimateRecipeNutrition({
    calories: n?.calories,
    protein: n?.protein,
    carbs: n?.carbs,
    fat: n?.fat,
    ingredients: recipe.ingredients.map((i) => ({
      canonicalName: i.canonicalName,
    })),
    dietaryTags: recipe.dietaryTags,
  });
}

export function calculateWasteReductionScore(
  recipeIngredients: EngineRecipeIngredient[],
  pantry: EnginePantryItem[],
): { score: number; usesExpiring: string[] } {
  const expiring = pantry.filter((p) => {
    const days = daysUntil(p.expiryDate);
    return days != null && days <= 3;
  });
  if (expiring.length === 0) return { score: 0.5, usesExpiring: [] };

  const recipeSet = new Set(recipeIngredients.map((i) => i.canonicalName));
  const used = expiring.filter((e) => recipeSet.has(e.canonicalName));
  const usesExpiring = used.map((u) => u.name || u.canonicalName);
  const score = clamp(0.4 + (used.length / expiring.length) * 0.6);
  return { score, usesExpiring };
}

export function buildExplanation(
  recipeName: string,
  data: MatchResult["explanationData"],
  breakdown: ScoreBreakdown,
): string {
  const parts: string[] = [];

  if (data.missingCount === 0 && data.partialCount === 0) {
    parts.push(
      `You already have all ${data.requiredCount} required ingredients for ${recipeName}.`,
    );
  } else if (data.missingCount === 0 && data.partialCount > 0) {
    parts.push(
      `You have every ingredient for ${recipeName}, though ${data.partialCount} may need a top-up on quantity.`,
    );
  } else if (data.missingCount === 1) {
    parts.push(
      `You're only missing 1 ingredient out of ${data.requiredCount} for ${recipeName}.`,
    );
  } else {
    parts.push(
      `This recipe matches ${data.availableCount} of ${data.requiredCount} required ingredients.`,
    );
  }

  if (data.totalTime <= 20) {
    parts.push(`It can be prepared in about ${data.totalTime} minutes.`);
  } else if (data.totalTime <= 40) {
    parts.push(`Total time is around ${data.totalTime} minutes.`);
  }

  if (data.usesExpiring.length > 0) {
    parts.push(
      `It helps use ingredients nearing expiry: ${data.usesExpiring.join(", ")}.`,
    );
  }

  if (data.preferenceHits.length > 0) {
    parts.push(`It aligns with your preferences (${data.preferenceHits.slice(0, 3).join(", ")}).`);
  }

  const dietWhy: string[] = data.dietWhy ?? [];
  if (dietWhy.length > 0) {
    parts.push(`Diet fit: ${dietWhy.slice(0, 3).join("; ")}.`);
  }

  if (breakdown.finalScore >= 85) {
    parts.push("Overall, this is one of your strongest SmartKitchen matches.");
  }

  return parts.join(" ");
}

export function calculateFinalScore(
  parts: {
    ingredientCoverage: number;
    pantryUtilization: number;
    missingIngredientPenalty: number;
    timeScore: number;
    preferenceScore: number;
    wasteReductionScore: number;
  },
  weights: ScoreWeights,
): ScoreBreakdown {
  // Normalize weights
  const weightSum =
    weights.ingredientCoverage +
    weights.pantryUtilization +
    weights.missingIngredientPenalty +
    weights.timeScore +
    weights.preferenceScore +
    weights.wasteReduction;

  const w = {
    ingredientCoverage: weights.ingredientCoverage / weightSum,
    pantryUtilization: weights.pantryUtilization / weightSum,
    missingIngredientPenalty: weights.missingIngredientPenalty / weightSum,
    timeScore: weights.timeScore / weightSum,
    preferenceScore: weights.preferenceScore / weightSum,
    wasteReduction: weights.wasteReduction / weightSum,
  };

  const weighted = {
    ingredientCoverage: parts.ingredientCoverage * w.ingredientCoverage * 100,
    pantryUtilization: parts.pantryUtilization * w.pantryUtilization * 100,
    missingIngredientPenalty:
      parts.missingIngredientPenalty * w.missingIngredientPenalty * 100,
    timeScore: parts.timeScore * w.timeScore * 100,
    preferenceScore: parts.preferenceScore * w.preferenceScore * 100,
    wasteReduction: parts.wasteReductionScore * w.wasteReduction * 100,
  };

  const finalScore =
    weighted.ingredientCoverage +
    weighted.pantryUtilization +
    weighted.missingIngredientPenalty +
    weighted.timeScore +
    weighted.preferenceScore +
    weighted.wasteReduction;

  return {
    ingredientCoverage: parts.ingredientCoverage,
    pantryUtilization: parts.pantryUtilization,
    missingIngredientPenalty: parts.missingIngredientPenalty,
    timeScore: parts.timeScore,
    preferenceScore: parts.preferenceScore,
    wasteReductionScore: parts.wasteReductionScore,
    weighted: {
      ingredientCoverage: Math.round(weighted.ingredientCoverage * 10) / 10,
      pantryUtilization: Math.round(weighted.pantryUtilization * 10) / 10,
      missingIngredientPenalty:
        Math.round(weighted.missingIngredientPenalty * 10) / 10,
      timeScore: Math.round(weighted.timeScore * 10) / 10,
      preferenceScore: Math.round(weighted.preferenceScore * 10) / 10,
      wasteReduction: Math.round(weighted.wasteReduction * 10) / 10,
    },
    finalScore: Math.round(finalScore * 10) / 10,
  };
}

function serializeEmptyProfile(
  profile: DietProfile | null | undefined,
): DietProfile {
  if (!profile) {
    return { dietaryTypes: ["none"], nutritionGoals: [], specialized: [], additional: [] };
  }
  return {
    dietaryTypes: profile.dietaryTypes?.length ? profile.dietaryTypes : ["none"],
    nutritionGoals: profile.nutritionGoals ?? [],
    specialized: profile.specialized ?? [],
    additional: profile.additional ?? [],
  };
}

function passesHardFilters(
  recipe: EngineRecipe,
  preferences?: UserPreferencesInput,
  options?: MatchOptions,
): boolean {
  const diet = options?.dietFilter || preferences?.diet;

  // Diet-based hard constraints (dietary types, normalized specialized diets, allergies, disliked)
  const dietProfile =
    options?.dietProfile ?? preferences?.dietProfile ?? null;

  const effectiveAllergies =
    preferences?.allergies ?? [];
  const effectiveDisliked =
    preferences?.dislikedIngredients ?? [];

  if (dietProfile || effectiveAllergies.length > 0 || effectiveDisliked.length > 0) {
    const normalizedProfile = serializeEmptyProfile(dietProfile);
    const nutrition = getRecipeNutrition(recipe);
    const evaluation = evaluateDietConstraints(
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
      normalizedProfile,
      {
        allergies: effectiveAllergies,
        dislikedIngredients: effectiveDisliked,
      },
    );
    if (!evaluation.passed) return false;
  }

  if (preferences?.allergies && preferences.allergies.length > 0) {
    const allergies = preferences.allergies.map((a) => a.toLowerCase());
    if (recipe.allergens.some((a) => allergies.includes(a.toLowerCase()))) {
      return false;
    }
    if (
      recipe.ingredients.some((i) => allergies.includes(i.canonicalName.toLowerCase()))
    ) {
      return false;
    }
  }

  if (options?.cuisineFilter) {
    if (recipe.cuisine.toLowerCase() !== options.cuisineFilter.toLowerCase()) {
      return false;
    }
  }
  if (options?.mealTypeFilter && options.mealTypeFilter !== "any") {
    if (recipe.mealType.toLowerCase() !== options.mealTypeFilter.toLowerCase()) {
      return false;
    }
  }
  if (options?.maxTimeOverride != null) {
    if (recipe.totalTime > options.maxTimeOverride) return false;
  } else if (preferences?.maxCookingTime && recipe.totalTime > preferences.maxCookingTime + 15) {
    // soft — allow slightly over
  }

  return true;
}

export function matchRecipe(
  recipe: EngineRecipe,
  pantry: EnginePantryItem[],
  options: MatchOptions = {},
): MatchResult | null {
  if (!passesHardFilters(recipe, options.preferences, options)) return null;

  const weights = mergeWeights({
    ...options.preferences?.scoreWeights,
    ...options.weights,
  });

  const statuses = matchIngredientStatuses(recipe.ingredients, pantry);
  const required = recipe.ingredients.filter((i) => !i.optional);
  const requiredCount = required.length || 1;

  const dietProfile =
    options.dietProfile ?? options.preferences?.dietProfile ?? null;

  const nutrition = getRecipeNutrition(recipe);

  const effectiveDietProfile = serializeEmptyProfile(dietProfile);

  const dietEvaluation =
    dietProfile
      ? evaluateDietConstraints(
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
          effectiveDietProfile,
          {
            allergies: options.preferences?.allergies ?? [],
            dislikedIngredients: options.preferences?.dislikedIngredients ?? [],
          },
        )
      : null;

  const effectiveProfile: DietProfile | undefined =
    dietProfile ?? (dietEvaluation ? effectiveDietProfile : undefined);


  const ingredientCoverage = calculateIngredientCoverage(
    statuses.available.filter((a) => !a.optional),
    statuses.partial.filter((p) => !p.optional),
    statuses.missing,
    requiredCount,
  );

  const quantityCoverage = calculateQuantityAwareCoverage(
    statuses.available,
    statuses.partial,
    recipe.ingredients,
  );

  const pantryUtilization = calculatePantryUtilization(recipe.ingredients, pantry);

  const missingPenalty = calculateMissingIngredientPenalty(
    statuses.missing.length,
    requiredCount,
    statuses.partial.filter((p) => !p.optional).length,
  );

  const maxTime =
    options.maxTimeOverride ??
    options.preferences?.maxCookingTime ??
    60;

  const timeScore = calculateTimeScore(
    recipe.totalTime,
    maxTime,
    options.preferences?.cookingSkill,
  );

  const pref = calculatePreferenceScore(recipe, options.preferences, {
    cuisineFilter: options.cuisineFilter,
    mealTypeFilter: options.mealTypeFilter,
    dietFilter: options.dietFilter,
  }, effectiveProfile);

  const waste = calculateWasteReductionScore(recipe.ingredients, pantry);

  const breakdown = calculateFinalScore(
    {
      ingredientCoverage: ingredientCoverage * 0.7 + quantityCoverage * 0.3,
      pantryUtilization,
      missingIngredientPenalty: missingPenalty,
      timeScore,
      preferenceScore: pref.score,
      wasteReductionScore: waste.score,
    },
    weights,
  );

  // Personalization boost (capped)
  const boost = options.interactionBoosts?.[recipe.id] ?? 0;
  const boostedScore = clamp((breakdown.finalScore + boost) / 100, 0, 1) * 100;
  breakdown.finalScore = Math.round(boostedScore * 10) / 10;

  const missingCount = statuses.missing.length;
  let category: MatchResult["category"] = "needs_shopping";
  if (missingCount === 0 && statuses.partial.filter((p) => !p.optional).length === 0) {
    category = "ready";
  } else if (missingCount <= 2 && ingredientCoverage >= 0.6) {
    category = "almost";
  }

  const explanationData = {
    availableCount: statuses.available.filter((a) => !a.optional).length,
    requiredCount,
    missingCount,
    partialCount: statuses.partial.filter((p) => !p.optional).length,
    totalTime: recipe.totalTime,
    usesExpiring: waste.usesExpiring,
    preferenceHits: pref.hits,
    dietWhy: pref.dietWhy ?? [],
    dietSuitability: pref.dietSuitability ?? 0.7,
  };

  const result: MatchResult = {
    recipeId: recipe.id,
    score: breakdown.finalScore,
    category,
    ingredientCoverage: Math.round(ingredientCoverage * 1000) / 1000,
    quantityCoverage: Math.round(quantityCoverage * 1000) / 1000,
    pantryUtilization: Math.round(pantryUtilization * 1000) / 1000,
    missingIngredients: statuses.missing,
    partialIngredients: statuses.partial.filter((p) => !p.optional),
    availableIngredients: statuses.available.filter((a) => !a.optional),
    optionalMissing: statuses.optionalMissing,
    wasteReductionScore: Math.round(waste.score * 100),
    scoreBreakdown: breakdown,
    dietaryCompliance: dietProfile
      ? {
          passed: dietEvaluation?.passed ?? true,
          violations: dietEvaluation?.violations ?? [],
          why: dietEvaluation?.satisfied ?? [],
          suitabilityScore: pref.dietSuitability,
        }
      : undefined,
    explanationData,
    explanation: "",
  };

  result.explanation = buildExplanation(recipe.name, explanationData, breakdown);
  return result;
}

export function rankRecipes(
  recipes: EngineRecipe[],
  pantry: EnginePantryItem[],
  options: MatchOptions = {},
): MatchResult[] {
  const results: MatchResult[] = [];
  for (const recipe of recipes) {
    const match = matchRecipe(recipe, pantry, options);
    if (match) results.push(match);
  }

  return results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.ingredientCoverage !== a.ingredientCoverage) {
      return b.ingredientCoverage - a.ingredientCoverage;
    }
    return a.explanationData.missingCount - b.explanationData.missingCount;
  });
}

export type SortMode =
  | "smart"
  | "fastest"
  | "fewest_missing"
  | "pantry_use"
  | "waste";

export function sortMatchResults(
  results: MatchResult[],
  mode: SortMode,
  recipeTimeMap?: Map<number, number>,
): MatchResult[] {
  const copy = [...results];
  switch (mode) {
    case "fastest":
      return copy.sort(
        (a, b) =>
          (recipeTimeMap?.get(a.recipeId) ?? a.explanationData.totalTime) -
          (recipeTimeMap?.get(b.recipeId) ?? b.explanationData.totalTime),
      );
    case "fewest_missing":
      return copy.sort(
        (a, b) =>
          a.missingIngredients.length - b.missingIngredients.length ||
          b.score - a.score,
      );
    case "pantry_use":
      return copy.sort(
        (a, b) => b.pantryUtilization - a.pantryUtilization || b.score - a.score,
      );
    case "waste":
      return copy.sort(
        (a, b) => b.wasteReductionScore - a.wasteReductionScore || b.score - a.score,
      );
    case "smart":
    default:
      return copy.sort((a, b) => b.score - a.score);
  }
}
