import { db } from "@/db";
import {
  pantryItems,
  recipeImageJobs,
  recipeIngredients,
  recipeInstructions,
  recipes,
  userPreferences,
} from "@/db/schema";
import {
  rankRecipes,
  sortMatchResults,
  type EnginePantryItem,
  type EngineRecipe,
  type MatchOptions,
  type SortMode,
} from "@/lib/matching/engine";
import { getInteractionBoosts, getUserContext } from "@/lib/user";
import { deriveImageStatus } from "@/lib/recipes/image-jobs";
import { estimateRecipeNutrition } from "@/lib/diet/nutrition";
import type {
  DietProfile,
  RankedRecipe,
  RecipeWithDetails,
  UserPreferencesInput,
} from "@/types";
import { eq, inArray } from "drizzle-orm";

export async function getAllRecipesWithDetails(): Promise<RecipeWithDetails[]> {
  const allRecipes = await db.select().from(recipes);
  if (allRecipes.length === 0) return [];

  const ids = allRecipes.map((r) => r.id);
  const imageJobs = ids.length
    ? await db.select().from(recipeImageJobs).where(inArray(recipeImageJobs.recipeId, ids))
    : [];
  const jobByRecipeId = new Map(imageJobs.map((job) => [job.recipeId, job]));
  const allIngredients = await db
    .select()
    .from(recipeIngredients)
    .where(inArray(recipeIngredients.recipeId, ids));
  const allInstructions = await db
    .select()
    .from(recipeInstructions)
    .where(inArray(recipeInstructions.recipeId, ids));

  return allRecipes.map((recipe) => ({
    id: recipe.id,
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
    dietaryTags: recipe.dietaryTags ?? [],
    allergens: recipe.allergens ?? [],
    equipment: recipe.equipment ?? [],
    image: recipe.image,
    imageStatus: deriveImageStatus(recipe.image, jobByRecipeId.get(recipe.id) ?? null),
    nutrition: recipe.nutrition,
    estimatedCostInr: recipe.estimatedCostInr ?? null,
    spiceLevel: recipe.spiceLevel,
    isAiGenerated: recipe.isAiGenerated,
    popularity: recipe.popularity,
    ingredients: allIngredients
      .filter((i) => i.recipeId === recipe.id)
      .map((i) => ({
        id: i.id,
        name: i.name,
        canonicalName: i.canonicalName,
        quantity: i.quantity,
        unit: i.unit,
        optional: i.optional,
      })),
    instructions: allInstructions
      .filter((i) => i.recipeId === recipe.id)
      .sort((a, b) => a.stepNumber - b.stepNumber)
      .map((i) => ({
        id: i.id,
        stepNumber: i.stepNumber,
        instruction: i.instruction,
      })),
  }));
}

export async function getRecipeById(id: number): Promise<RecipeWithDetails | null> {
  const [recipe] = await db.select().from(recipes).where(eq(recipes.id, id)).limit(1);
  if (!recipe) return null;

  const ingredients = await db
    .select()
    .from(recipeIngredients)
    .where(eq(recipeIngredients.recipeId, id));
  const instructions = await db
    .select()
    .from(recipeInstructions)
    .where(eq(recipeInstructions.recipeId, id));
  const [imageJob] = await db
    .select()
    .from(recipeImageJobs)
    .where(eq(recipeImageJobs.recipeId, id))
    .limit(1);

  return {
    id: recipe.id,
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
    dietaryTags: recipe.dietaryTags ?? [],
    allergens: recipe.allergens ?? [],
    equipment: recipe.equipment ?? [],
    image: recipe.image,
    imageStatus: deriveImageStatus(recipe.image, imageJob ?? null),
    nutrition: recipe.nutrition,
    estimatedCostInr: recipe.estimatedCostInr ?? null,
    spiceLevel: recipe.spiceLevel,
    isAiGenerated: recipe.isAiGenerated,
    popularity: recipe.popularity,
    ingredients: ingredients.map((i) => ({
      id: i.id,
      name: i.name,
      canonicalName: i.canonicalName,
      quantity: i.quantity,
      unit: i.unit,
      optional: i.optional,
    })),
    instructions: instructions
      .sort((a, b) => a.stepNumber - b.stepNumber)
      .map((i) => ({
        id: i.id,
        stepNumber: i.stepNumber,
        instruction: i.instruction,
      })),
  };
}

function dietProfileFromRow(row: {
  dietPreferences?: {
    dietaryTypes: string[];
    nutritionGoals: string[];
    specialized: string[];
    additional: string[];
  } | null;
  diet?: string | null;
}): DietProfile | undefined {
  if (row.dietPreferences && Array.isArray(row.dietPreferences.dietaryTypes)) {
    return {
      dietaryTypes: row.dietPreferences.dietaryTypes ?? ["none"],
      nutritionGoals: row.dietPreferences.nutritionGoals ?? [],
      specialized: row.dietPreferences.specialized ?? [],
      additional: row.dietPreferences.additional ?? [],
    };
  }
  // legacy single-diet preference
  const legacy = row.diet ?? "no_preference";
  if (legacy === "no_preference" || legacy === "non_vegetarian") {
    return { dietaryTypes: ["none"], nutritionGoals: [], specialized: [], additional: [] };
  }
  return {
    dietaryTypes: [legacy],
    nutritionGoals: [],
    specialized: [],
    additional: [],
  };
}

function toEngineRecipe(recipe: RecipeWithDetails): EngineRecipe {
  const nutrition = estimateRecipeNutrition({
    calories: recipe.nutrition?.calories,
    protein: recipe.nutrition?.protein,
    carbs: recipe.nutrition?.carbs,
    fat: recipe.nutrition?.fat,
    ingredients: recipe.ingredients.map((i) => ({ canonicalName: i.canonicalName })),
    dietaryTags: recipe.dietaryTags,
  });
  return {
    id: recipe.id,
    name: recipe.name,
    cuisine: recipe.cuisine,
    mealType: recipe.mealType,
    difficulty: recipe.difficulty,
    totalTime: recipe.totalTime,
    dietaryTags: recipe.dietaryTags,
    allergens: recipe.allergens,
    equipment: recipe.equipment,
    spiceLevel: recipe.spiceLevel,
    nutrition,
    ingredients: recipe.ingredients.map((i) => ({
      canonicalName: i.canonicalName,
      name: i.name,
      quantity: i.quantity,
      unit: i.unit,
      optional: i.optional,
    })),
  };
}

function toEnginePantry(
  items: Array<{
    canonicalName: string;
    name: string;
    quantity: number;
    unit: string;
    expiryDate?: string | null;
    category?: string | null;
  }>,
): EnginePantryItem[] {
  return items.map((i) => ({
    canonicalName: i.canonicalName,
    name: i.name,
    quantity: i.quantity,
    unit: i.unit,
    expiryDate: i.expiryDate,
    category: i.category ?? undefined,
  }));
}

export async function matchRecipesForUser(options?: {
  sort?: SortMode;
  minCoverage?: number;
  cuisine?: string | null;
  mealType?: string | null;
  diet?: string | null;
  maxTime?: number | null;
  difficulty?: string | null;
  searchIngredients?: string[];
}): Promise<RankedRecipe[]> {
  const ctx = await getUserContext();
  const all = await getAllRecipesWithDetails();
  const boosts = await getInteractionBoosts(ctx.user.id);

  const prefs: UserPreferencesInput | undefined = ctx.preferences
    ? {
        diet: ctx.preferences.diet as UserPreferencesInput["diet"],
        dietProfile: dietProfileFromRow(ctx.preferences),
        cuisinePreferences: ctx.preferences.cuisinePreferences ?? [],
        cookingSkill: ctx.preferences.cookingSkill as UserPreferencesInput["cookingSkill"],
        maxCookingTime: ctx.preferences.maxCookingTime,
        preferredMeal: ctx.preferences.preferredMeal as UserPreferencesInput["preferredMeal"],
        allergies: ctx.preferences.allergies ?? [],
        dislikedIngredients: ctx.preferences.dislikedIngredients ?? [],
        equipment: ctx.preferences.equipment ?? [],
        scoreWeights: ctx.preferences.scoreWeights ?? undefined,
      }
    : undefined;

  let pantry = toEnginePantry(ctx.pantry);

  // If search mentions extra ingredients, temporarily merge them for matching intent
  if (options?.searchIngredients && options.searchIngredients.length > 0) {
    for (const ing of options.searchIngredients) {
      if (!pantry.some((p) => p.canonicalName === ing)) {
        pantry.push({
          canonicalName: ing,
          name: ing,
          quantity: 1,
          unit: "count",
        });
      }
    }
  }

  const matchOptions: MatchOptions = {
    preferences: prefs,
    cuisineFilter: options?.cuisine,
    mealTypeFilter: options?.mealType,
    dietFilter: options?.diet ?? prefs?.diet,
    maxTimeOverride: options?.maxTime,
    interactionBoosts: boosts,
    dietProfile: prefs?.dietProfile,
  };

  const engineRecipes = all.map(toEngineRecipe);
  let matches = rankRecipes(engineRecipes, pantry, matchOptions);

  if (options?.difficulty) {
    const allowed = options.difficulty.toLowerCase();
    matches = matches.filter((m) => {
      const recipe = all.find((r) => r.id === m.recipeId);
      return recipe?.difficulty.toLowerCase() === allowed;
    });
  }

  if (options?.minCoverage != null) {
    matches = matches.filter((m) => m.ingredientCoverage >= options.minCoverage!);
  }

  matches = sortMatchResults(matches, options?.sort ?? "smart");

  const byId = new Map(all.map((r) => [r.id, r]));
  return matches
    .map((match) => {
      const recipe = byId.get(match.recipeId);
      if (!recipe) return null;
      return { ...recipe, match };
    })
    .filter(Boolean) as RankedRecipe[];
}

export async function getPantryEngineItems(userId: number): Promise<EnginePantryItem[]> {
  const items = await db.select().from(pantryItems).where(eq(pantryItems.userId, userId));
  return toEnginePantry(items);
}

export async function getPreferencesInput(userId: number): Promise<UserPreferencesInput | undefined> {
  const [prefs] = await db
    .select()
    .from(userPreferences)
    .where(eq(userPreferences.userId, userId))
    .limit(1);
  if (!prefs) return undefined;
  return {
    diet: prefs.diet as UserPreferencesInput["diet"],
    dietProfile: dietProfileFromRow(prefs),
    cuisinePreferences: prefs.cuisinePreferences ?? [],
    cookingSkill: prefs.cookingSkill as UserPreferencesInput["cookingSkill"],
    maxCookingTime: prefs.maxCookingTime,
    preferredMeal: prefs.preferredMeal as UserPreferencesInput["preferredMeal"],
    allergies: prefs.allergies ?? [],
    dislikedIngredients: prefs.dislikedIngredients ?? [],
    equipment: prefs.equipment ?? [],
    scoreWeights: prefs.scoreWeights ?? undefined,
  };
}
