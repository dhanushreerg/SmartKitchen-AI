import { db } from "@/db";
import { pantryItems } from "@/db/schema";
import {
  buildDietSummary,
  normalizeProfile,
  serializeDietProfile,
} from "@/lib/diet/rules";
import { estimateRecipeNutrition } from "@/lib/diet/nutrition";
import { matchRecipesForUser } from "@/lib/recipes/service";
import { findSubstitutions } from "@/lib/substitutions/engine";
import { ensureDemoUser, getUserContext } from "@/lib/user";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const STOP_WORDS = new Set(["none", "food", "and"]);

export async function GET(request: Request) {
  try {
    const user = await ensureDemoUser();
    const ctx = await getUserContext();
    const profile = normalizeProfile(ctx.preferences?.dietPreferences);

    const { searchParams } = new URL(request.url);
    const sort = (searchParams.get("sort") as "smart" | "fastest" | "fewest_missing" | "pantry_use" | "waste") || "smart";
    const mealType = searchParams.get("mealType");
    const maxTime = searchParams.get("maxTime");
    const minCalories = searchParams.get("minCalories");
    const maxCalories = searchParams.get("maxCalories");
    const minProtein = searchParams.get("minProtein");

    const ranked = await matchRecipesForUser({
      sort,
      mealType: mealType || null,
      maxTime: maxTime ? Number(maxTime) : null,
    });

    const pantryCanonicals = ctx.pantry.map((p) => p.canonicalName);

    const enriched = [];
    for (const recipe of ranked) {
      const nutrition = estimateRecipeNutrition({
        calories: recipe.nutrition?.calories,
        protein: recipe.nutrition?.protein,
        carbs: recipe.nutrition?.carbs,
        fat: recipe.nutrition?.fat,
        ingredients: recipe.ingredients.map((i) => ({ canonicalName: i.canonicalName })),
        dietaryTags: recipe.dietaryTags,
      });

      // filters on nutrition
      if (minCalories && nutrition.calories < Number(minCalories)) continue;
      if (maxCalories && nutrition.calories > Number(maxCalories)) continue;
      if (minProtein && nutrition.protein < Number(minProtein)) continue;

      const missing = recipe.match.missingIngredients;
      const substitutions = (
        await Promise.all(
          missing.slice(0, 3).map(async (m) => {
            try {
              return {
                missing: m.name,
                suggestions: findSubstitutions({
                  missingIngredient: m.name,
                  recipeName: recipe.name,
                  recipeCuisine: recipe.cuisine,
                  recipeDescription: recipe.description,
                  mealType: recipe.mealType,
                  requiredQuantity: m.requiredQuantity,
                  requiredUnit: m.requiredUnit,
                  pantryCanonicalNames: pantryCanonicals,
                }).slice(0, 2),
              };
            } catch {
              return { missing: m.name, suggestions: [] };
            }
          }),
        )
      ).filter((s) => s.suggestions.length > 0);

      const pantryIngredientNames = new Set(pantryCanonicals);
      const usedIngredients = recipe.match.availableIngredients.map((i) => i.name);
      const unusedRequired = recipe.match.partialIngredients.map((i) => i.name).filter(
        (n) => !usedIngredients.includes(n),
      );

      enriched.push({
        ...recipe,
        nutrition,
        whyDiet: recipe.match.explanationData.dietWhy ?? [],
        dietCompliance: recipe.match.dietaryCompliance,
        usedIngredients,
        missingIngredients: missing.map((m) => m.name),
        partialIngredients: unusedRequired,
        substitutions,
        dietSummary: serializeDietProfile(profile),
      });
    }

    const summary = buildDietSummary(profile);

    // order by suitability of dietary goals when diet profile is involved
    if (sort === "smart") {
      enriched.sort((a, b) => {
        const aSuitability = a.match.explanationData.dietSuitability ?? 0;
        const bSuitability = b.match.explanationData.dietSuitability ?? 0;
        const aFinal = a.match.score * 0.65 + aSuitability * 35;
        const bFinal = b.match.score * 0.65 + bSuitability * 35;
        return bFinal - aFinal;
      });
    }

    // keep the original sort-based order semantics
    if (sort !== "smart") {
      enriched.sort((a, b) => {
        if (sort === "fastest") return a.totalTime - b.totalTime;
        if (sort === "fewest_missing")
          return a.match.missingIngredients.length - b.match.missingIngredients.length;
        if (sort === "pantry_use") return b.match.pantryUtilization - a.match.pantryUtilization;
        if (sort === "waste") return b.match.wasteReductionScore - a.match.wasteReductionScore;
        return b.match.score - a.match.score;
      });
    }

    return NextResponse.json({
      dietProfile: profile,
      dietSummary: summary,
      dietTypes: profile.dietaryTypes?.filter((t) => !STOP_WORDS.has(t)) ?? [],
      recipes: enriched,
      count: enriched.length,
      compliantCount: enriched.length,
    });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Failed to load diet recommendations" }, { status: 500 });
  }
}
