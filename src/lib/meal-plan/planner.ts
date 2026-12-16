import { evaluateHealthSuitability } from "@/lib/diet/health-rules";
import { estimateRecipeNutrition } from "@/lib/diet/nutrition";
import { evaluateDietConstraints, normalizeProfile } from "@/lib/diet/rules";
import { getIngredientCategory } from "@/lib/ingredients/normalize";
import { resolveRecipeImage } from "@/lib/recipes/images";
import { daysUntil } from "@/lib/utils";
import type { DietProfile, RecipeWithDetails } from "@/types";

export const DAYS_OF_WEEK = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const;

export const MEAL_SLOTS = ["breakfast", "lunch", "snack", "dinner"] as const;
export type MealSlot = (typeof MEAL_SLOTS)[number];

export interface MealPlanRecipeSnapshot {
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
    sodium?: number;
  };
  ingredients: Array<{
    name: string;
    canonicalName: string;
    quantity: number;
    unit: string;
    optional?: boolean;
  }>;
  instructions: string[];
}

export interface PlannedMealItem {
  dayOfWeek: string;
  dayIndex: number;
  mealSlot: MealSlot;
  recipeId: number | null;
  recipeSnapshot: MealPlanRecipeSnapshot;
  servings: number;
  completed: boolean;
}

export interface GeneratedWeeklyPlan {
  title: string;
  startDate: string;
  endDate: string;
  householdSize: number;
  dailyCalorieTarget: number;
  items: PlannedMealItem[];
  shoppingList: Array<{
    name: string;
    canonicalName: string;
    quantity: number;
    unit: string;
    category: string;
    inPantry: boolean;
    estimatedCostInr?: number | null;
  }>;
  reuseSuggestions: string[];
  estimatedWeeklyCostInr: number | null;
  costNote: string;
}

export interface PlannerContext {
  recipes: RecipeWithDetails[];
  pantry: Array<{
    canonicalName: string;
    name: string;
    quantity: number;
    unit: string;
    expiryDate?: string | null;
    purchasePrice?: number | null;
  }>;
  dietProfile: DietProfile;
  allergies: string[];
  intolerances?: string[];
  dislikedIngredients: string[];
  healthConditions: string[];
  preferredCuisines: string[];
  maxCookingTime: number;
  householdSize: number;
  dailyCalorieTarget: number;
  dailyBudgetInr?: number | null;
  excludeRecipeIds?: number[];
}

function effectiveSpecialized(profile: DietProfile, healthConditions: string[]): DietProfile {
  const spec = new Set(profile.specialized ?? []);
  if (healthConditions.includes("celiac")) spec.add("gluten_free");
  if (healthConditions.includes("lactose_intolerance")) spec.add("dairy_free");
  return { ...profile, specialized: [...spec] };
}

export function filterEligibleRecipesForPlanner(ctx: PlannerContext): Array<{
  recipe: RecipeWithDetails;
  nutrition: ReturnType<typeof estimateRecipeNutrition>;
  score: number;
}> {
  const profile = effectiveSpecialized(normalizeProfile(ctx.dietProfile), ctx.healthConditions);
  const allAllergies = [...ctx.allergies, ...(ctx.intolerances ?? [])];
  const pantrySet = new Set(ctx.pantry.map((p) => p.canonicalName));
  const expiringSet = new Set(
    ctx.pantry
      .filter((p) => {
        const d = daysUntil(p.expiryDate);
        return d != null && d >= 0 && d <= 3;
      })
      .map((p) => p.canonicalName),
  );
  const prefCuisines = new Set(ctx.preferredCuisines.map((c) => c.toLowerCase()));
  const excluded = new Set(ctx.excludeRecipeIds ?? []);

  const candidates: Array<{
    recipe: RecipeWithDetails;
    nutrition: ReturnType<typeof estimateRecipeNutrition>;
    score: number;
  }> = [];

  for (const recipe of ctx.recipes) {
    if (excluded.has(recipe.id)) continue;
    const nutrition = estimateRecipeNutrition({
      calories: recipe.nutrition?.calories,
      protein: recipe.nutrition?.protein,
      carbs: recipe.nutrition?.carbs,
      fat: recipe.nutrition?.fat,
      ingredients: recipe.ingredients.map((i) => ({ canonicalName: i.canonicalName })),
      dietaryTags: recipe.dietaryTags,
    });
    if (recipe.nutrition?.sodium != null) nutrition.sodium = recipe.nutrition.sodium;

    const evalResult = evaluateDietConstraints(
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
      profile,
      { allergies: allAllergies, dislikedIngredients: ctx.dislikedIngredients },
    );
    if (!evalResult.passed) continue;

    let score = 50;
    const req = recipe.ingredients.filter((i) => !i.optional);
    const inPantry = req.filter((i) => pantrySet.has(i.canonicalName)).length;
    const usesExpiring = req.filter((i) => expiringSet.has(i.canonicalName)).length;
    score += (inPantry / Math.max(req.length, 1)) * 28;
    score += usesExpiring * 14;

    // Regional & cuisine alignment
    const cuisineKey = recipe.cuisine.toLowerCase();
    const regionKey = (recipe.region ?? "").toLowerCase();
    if (prefCuisines.size > 0) {
      if (
        prefCuisines.has(cuisineKey) ||
        (regionKey && prefCuisines.has(regionKey)) ||
        (cuisineKey === "indian" &&
          [...prefCuisines].some((c) =>
            ["south_indian", "north_indian", "karnataka", "andhra", "telangana", "tamil", "kerala", "maharashtrian", "bengali", "gujarati", "punjabi", "rajasthani", "indian"].includes(c),
          ))
      ) {
        score += 12;
      }
    }

    // Time fit
    if (recipe.totalTime <= ctx.maxCookingTime) score += 8;
    else score -= 6;

    // Health fit
    const healthFit = evaluateHealthSuitability(
      { spiceLevel: recipe.spiceLevel, nutrition, ingredients: recipe.ingredients },
      ctx.healthConditions,
    );
    score += healthFit.scoreBonus * 30;

    // Budget fit
    if (ctx.dailyBudgetInr && recipe.estimatedCostInr) {
      const perMealBudget = ctx.dailyBudgetInr / 4;
      if (recipe.estimatedCostInr <= perMealBudget * 1.2) score += 6;
    }

    candidates.push({ recipe, nutrition, score });
  }

  return candidates.sort((a, b) => b.score - a.score);
}

function toSnapshot(
  recipe: RecipeWithDetails,
  nutrition: ReturnType<typeof estimateRecipeNutrition>,
): MealPlanRecipeSnapshot {
  return {
    name: recipe.name,
    description: recipe.description,
    cuisine: recipe.cuisine,
    region: recipe.region ?? null,
    totalTime: recipe.totalTime,
    difficulty: recipe.difficulty,
    servings: recipe.servings,
    image: resolveRecipeImage({
      id: recipe.id,
      name: recipe.name,
      cuisine: recipe.cuisine,
      image: recipe.image,
    }),
    dietaryTags: recipe.dietaryTags,
    nutrition: {
      calories: nutrition.calories,
      protein: nutrition.protein,
      carbs: nutrition.carbs,
      fat: nutrition.fat,
      fiber: nutrition.fiber,
      sugar: nutrition.sugar,
      sodium: nutrition.sodium,
    },
    ingredients: recipe.ingredients.map((i) => ({
      name: i.name,
      canonicalName: i.canonicalName,
      quantity: i.quantity,
      unit: i.unit,
      optional: i.optional,
    })),
    instructions: recipe.instructions.map((s) => s.instruction),
  };
}

/**
 * Generates a full 7-day Monday–Sunday meal plan with variety controls,
 * pantry prioritization, aggregated shopping list, and ingredient reuse tips.
 */
export function generateWeeklyMealPlan(ctx: PlannerContext): GeneratedWeeklyPlan {
  const eligible = filterEligibleRecipesForPlanner(ctx);
  const items: PlannedMealItem[] = [];
  const usedCounts = new Map<number, number>();
  const lastUsedDay = new Map<number, number>();

  const slotCalorieTarget: Record<MealSlot, number> = {
    breakfast: ctx.dailyCalorieTarget * 0.25,
    lunch: ctx.dailyCalorieTarget * 0.35,
    snack: ctx.dailyCalorieTarget * 0.12,
    dinner: ctx.dailyCalorieTarget * 0.28,
  };

  function pickForSlot(dayIndex: number, slot: MealSlot) {
    if (eligible.length === 0) return null;

    // Prefer recipes matching the meal slot, then close fallback slots
    const slotMatch = (mealType: string) => {
      const m = mealType.toLowerCase();
      if (m === slot) return 22;
      if (slot === "dinner" && m === "lunch") return 14;
      if (slot === "lunch" && m === "dinner") return 14;
      if (slot === "snack" && m === "breakfast") return 8;
      return 0;
    };

    let best: (typeof eligible)[number] | null = null;
    let bestScore = -Infinity;

    for (const candidate of eligible) {
      const id = candidate.recipe.id;
      const uses = usedCounts.get(id) ?? 0;
      const prevDay = lastUsedDay.get(id);

      // Strong diversity penalty so recipes don't repeat consecutively or excessively
      let s = candidate.score + slotMatch(candidate.recipe.mealType);
      s -= uses * 35;
      if (prevDay != null && dayIndex - prevDay <= 1) s -= 45;
      // Calorie proximity for slot
      const calDiff = Math.abs(candidate.nutrition.calories - slotCalorieTarget[slot]);
      s -= Math.min(18, calDiff / 25);

      // Early days get stronger expiring-pantry boost
      if (dayIndex <= 2) {
        s += candidate.score * 0.1;
      }

      if (s > bestScore) {
        bestScore = s;
        best = candidate;
      }
    }

    if (best) {
      usedCounts.set(best.recipe.id, (usedCounts.get(best.recipe.id) ?? 0) + 1);
      lastUsedDay.set(best.recipe.id, dayIndex);
    }
    return best;
  }

  for (let dayIndex = 0; dayIndex < DAYS_OF_WEEK.length; dayIndex++) {
    const dayOfWeek = DAYS_OF_WEEK[dayIndex];
    for (const slot of MEAL_SLOTS) {
      const picked = pickForSlot(dayIndex, slot);
      if (!picked) continue;
      items.push({
        dayOfWeek,
        dayIndex,
        mealSlot: slot,
        recipeId: picked.recipe.id,
        recipeSnapshot: toSnapshot(picked.recipe, picked.nutrition),
        servings: ctx.householdSize,
        completed: false,
      });
    }
  }

  // Aggregate weekly shopping list and ingredient reuse insights
  const pantryByCanonical = new Map(ctx.pantry.map((p) => [p.canonicalName, p]));
  const agg = new Map<
    string,
    { name: string; canonicalName: string; quantity: number; unit: string; recipeCount: number }
  >();

  for (const item of items) {
    const scale = item.servings / Math.max(item.recipeSnapshot.servings || 1, 1);
    for (const ing of item.recipeSnapshot.ingredients) {
      if (ing.optional) continue;
      const existing = agg.get(ing.canonicalName);
      const qty = Math.round(ing.quantity * scale * 10) / 10;
      if (!existing) {
        agg.set(ing.canonicalName, {
          name: ing.name,
          canonicalName: ing.canonicalName,
          quantity: qty,
          unit: ing.unit,
          recipeCount: 1,
        });
      } else {
        existing.quantity = Math.round((existing.quantity + qty) * 10) / 10;
        existing.recipeCount += 1;
      }
    }
  }

  const shoppingList = [...agg.values()]
    .map((entry) => {
      const pantryItem = pantryByCanonical.get(entry.canonicalName);
      const inPantry = Boolean(pantryItem && pantryItem.quantity >= entry.quantity);
      const neededQty = pantryItem
        ? Math.max(0, Math.round((entry.quantity - pantryItem.quantity) * 10) / 10)
        : entry.quantity;
      return {
        name: entry.name,
        canonicalName: entry.canonicalName,
        quantity: inPantry ? entry.quantity : Math.max(0.5, neededQty),
        unit: entry.unit,
        category: getIngredientCategory(entry.canonicalName),
        inPantry,
        estimatedCostInr: pantryItem?.purchasePrice ?? null,
      };
    })
    .sort((a, b) => Number(a.inPantry) - Number(b.inPantry) || a.category.localeCompare(b.category));

  const reused = [...agg.values()]
    .filter((e) => e.recipeCount >= 3)
    .sort((a, b) => b.recipeCount - a.recipeCount)
    .slice(0, 5);

  const reuseSuggestions = reused.map(
    (r) =>
      `${r.name} is reused across ${r.recipeCount} meals this week (~${r.quantity} ${r.unit} total) — buy once and prep ahead to cut waste.`,
  );

  // Only sum reliable estimated cost when recipes carry cost estimates
  const pricedMeals = items.filter((it) => {
    const rec = eligible.find((e) => e.recipe.id === it.recipeId)?.recipe;
    return rec?.estimatedCostInr != null;
  });
  let estimatedWeeklyCostInr: number | null = null;
  let costNote = "Estimated cost unavailable until ingredient prices are entered in Inventory.";
  if (pricedMeals.length >= Math.max(1, Math.floor(items.length * 0.5))) {
    const sum = items.reduce((acc, it) => {
      const rec = eligible.find((e) => e.recipe.id === it.recipeId)?.recipe;
      const baseCost = rec?.estimatedCostInr ?? 55;
      const scale = it.servings / Math.max(it.recipeSnapshot.servings || 1, 1);
      return acc + baseCost * scale;
    }, 0);
    estimatedWeeklyCostInr = Math.round(sum);
    costNote =
      "Illustrative weekly estimate based on standard Indian home-cooking ingredient costs. Enter actual purchase prices in Inventory for personalized cost tracking.";
  }

  const start = new Date();
  const end = new Date(start);
  end.setDate(start.getDate() + 6);

  return {
    title: `7-Day Smart Menu (${start.toLocaleDateString("en-IN", { month: "short", day: "numeric" })} – ${end.toLocaleDateString("en-IN", { month: "short", day: "numeric" })})`,
    startDate: start.toISOString().slice(0, 10),
    endDate: end.toISOString().slice(0, 10),
    householdSize: ctx.householdSize,
    dailyCalorieTarget: ctx.dailyCalorieTarget,
    items,
    shoppingList,
    reuseSuggestions,
    estimatedWeeklyCostInr,
    costNote,
  };
}
