import { db } from "@/db";
import { cookingHistory } from "@/db/schema";
import {
  type EnginePantryItem,
  type EngineRecipe,
  matchRecipe,
} from "@/lib/matching/engine";
import { estimateRecipeNutrition } from "@/lib/diet/nutrition";
import { getRecipeById } from "@/lib/recipes/service";
import {
  ensureDemoUser,
  getInteractionBoosts,
  getUserContext,
} from "@/lib/user";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;

    // Validate the ID before querying the database.
    if (!/^\d+$/.test(id)) {
      return NextResponse.json(
        { error: "Invalid recipe ID" },
        { status: 400 },
      );
    }

    const recipeId = Number(id);

    if (!Number.isSafeInteger(recipeId) || recipeId <= 0) {
      return NextResponse.json(
        { error: "Invalid recipe ID" },
        { status: 400 },
      );
    }

    const recipe = await getRecipeById(recipeId);

    if (!recipe) {
      return NextResponse.json(
        { error: "Recipe not found" },
        { status: 404 },
      );
    }

    const ctx = await getUserContext();
    const boosts = await getInteractionBoosts(ctx.user.id);

    const pantry: EnginePantryItem[] = ctx.pantry.map((p) => ({
      canonicalName: p.canonicalName,
      name: p.name,
      quantity: p.quantity,
      unit: p.unit,
      expiryDate: p.expiryDate,
      category: p.category,
    }));

    const nutrition = estimateRecipeNutrition({
      calories: recipe.nutrition?.calories,
      protein: recipe.nutrition?.protein,
      carbs: recipe.nutrition?.carbs,
      fat: recipe.nutrition?.fat,
      ingredients: recipe.ingredients.map((i) => ({
        canonicalName: i.canonicalName,
      })),
      dietaryTags: recipe.dietaryTags,
    });

    const engineRecipe: EngineRecipe = {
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

    const dietProfile = ctx.preferences
      ? ctx.preferences.dietPreferences ??
        {
          dietaryTypes:
            ctx.preferences.diet === "no_preference"
              ? ["none"]
              : [ctx.preferences.diet],
          nutritionGoals: [],
          specialized: [],
          additional: [],
        }
      : undefined;

    const prefs = ctx.preferences
      ? {
          diet: ctx.preferences.diet as "no_preference",
          dietProfile,
          cuisinePreferences: ctx.preferences.cuisinePreferences ?? [],
          cookingSkill: ctx.preferences.cookingSkill as "beginner",
          maxCookingTime: ctx.preferences.maxCookingTime,
          preferredMeal: ctx.preferences.preferredMeal as "any",
          allergies: ctx.preferences.allergies ?? [],
          dislikedIngredients:
            ctx.preferences.dislikedIngredients ?? [],
          equipment: ctx.preferences.equipment ?? [],
          scoreWeights: ctx.preferences.scoreWeights ?? undefined,
        }
      : undefined;

    const match = matchRecipe(engineRecipe, pantry, {
      preferences: prefs,
      interactionBoosts: boosts,
      dietProfile,
    });

    // Track recipe view.
    const user = await ensureDemoUser();

    await db.insert(cookingHistory).values({
      userId: user.id,
      recipeId: recipe.id,
      action: "viewed",
    });

    return NextResponse.json({ recipe, match });
  } catch (error) {
    console.error("Failed to load recipe:", error);

    return NextResponse.json(
      { error: "Failed to load recipe" },
      { status: 500 },
    );
  }
}