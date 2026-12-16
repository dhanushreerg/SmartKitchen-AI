import { seedDatabase } from "@/db/seed";
import { evaluateHealthSuitability } from "@/lib/diet/health-rules";
import { estimateRecipeNutrition } from "@/lib/diet/nutrition";
import { generateRecipeFromPantry } from "@/lib/ai/llm";
import { matchRecipesForUser } from "@/lib/recipes/service";
import { getUserContext } from "@/lib/user";
import { normalizeProfile } from "@/lib/diet/rules";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Hybrid Recipe Recommendation & Generation Endpoint:
 * Layer 1 — Database Recipes (filtered by diet, health, allergies, region, time, macros)
 * Layer 2 — Optional AI Recipe Generation when DB variety is low or explicitly requested
 * Layer 3 — Diversity & Health-aware Ranking
 */
export async function GET(request: Request) {
  try {
    await seedDatabase(false).catch(() => null);
    const { searchParams } = new URL(request.url);
    const region = searchParams.get("region");
    const cuisine = searchParams.get("cuisine");
    const mealType = searchParams.get("mealType");
    const maxTime = searchParams.get("maxTime") ? Number(searchParams.get("maxTime")) : null;
    const minProtein = searchParams.get("minProtein") ? Number(searchParams.get("minProtein")) : null;
    const maxCalories = searchParams.get("maxCalories") ? Number(searchParams.get("maxCalories")) : null;
    const includeAi = searchParams.get("includeAi") === "true";

    const ctx = await getUserContext();
    const healthConditions = ctx.preferences?.healthConditions ?? [];
    const intolerances = ctx.preferences?.intolerances ?? [];
    const ranked = await matchRecipesForUser({
      sort: "smart",
      cuisine: cuisine || null,
      mealType: mealType || null,
      maxTime,
    });

    // Apply region, intolerance, macro, and health scoring + diversity control
    const seenCuisines = new Map<string, number>();
    const intoleranceSet = new Set(intolerances.map((i) => i.toLowerCase()));

    const filtered = ranked
      .filter((r) => {
        if (region && (r.region ?? "").toLowerCase() !== region.toLowerCase()) return false;
        if (
          intoleranceSet.size > 0 &&
          r.ingredients.some((i) => intoleranceSet.has(i.canonicalName.toLowerCase()))
        ) {
          return false;
        }
        const n = estimateRecipeNutrition({
          calories: r.nutrition?.calories,
          protein: r.nutrition?.protein,
          carbs: r.nutrition?.carbs,
          fat: r.nutrition?.fat,
          ingredients: r.ingredients.map((i) => ({ canonicalName: i.canonicalName })),
          dietaryTags: r.dietaryTags,
        });
        if (minProtein != null && n.protein < minProtein) return false;
        if (maxCalories != null && n.calories > maxCalories) return false;
        return true;
      })
      .map((r) => {
        const nutrition = estimateRecipeNutrition({
          calories: r.nutrition?.calories,
          protein: r.nutrition?.protein,
          carbs: r.nutrition?.carbs,
          fat: r.nutrition?.fat,
          ingredients: r.ingredients.map((i) => ({ canonicalName: i.canonicalName })),
          dietaryTags: r.dietaryTags,
        });
        if (r.nutrition?.sodium != null) nutrition.sodium = r.nutrition.sodium;
        const health = evaluateHealthSuitability(
          { spiceLevel: r.spiceLevel, nutrition, ingredients: r.ingredients },
          healthConditions,
        );
        const key = `${r.cuisine}:${r.region ?? r.mealType}`;
        const repeat = seenCuisines.get(key) ?? 0;
        seenCuisines.set(key, repeat + 1);
        const diversityPenalty = repeat >= 3 ? (repeat - 2) * 3 : 0;
        const adjustedScore = Math.max(
          0,
          Math.min(100, Math.round((r.match.score + health.scoreBonus * 15 - diversityPenalty) * 10) / 10),
        );
        return {
          ...r,
          nutrition,
          healthNotes: health.notes,
          healthCautions: health.cautions,
          match: { ...r.match, score: adjustedScore },
        };
      })
      .sort((a, b) => b.match.score - a.match.score);

    // Layer 2: if caller requests AI supplement or DB variety < 3 and pantry has items
    let aiSuggestion = null;
    if ((includeAi || filtered.length < 3) && ctx.pantry.length > 0) {
      const generated = await generateRecipeFromPantry(
        ctx.pantry.map((p) => ({
          name: p.name,
          canonicalName: p.canonicalName,
          quantity: p.quantity,
          unit: p.unit,
        })),
        {
          diet: ctx.preferences?.diet,
          maxTime: maxTime ?? ctx.preferences?.maxCookingTime,
          mealType: mealType ?? ctx.preferences?.preferredMeal,
          cuisine: region ?? cuisine ?? undefined,
          dietProfile: normalizeProfile(ctx.preferences?.dietPreferences ?? null),
          allergies: [...(ctx.preferences?.allergies ?? []), ...intolerances],
          dislikedIngredients: ctx.preferences?.dislikedIngredients ?? [],
        },
      );
      aiSuggestion = {
        ...generated.recipe,
        validation: generated.validation,
        isAiGenerated: true,
      };
    }

    return NextResponse.json({
      recipes: filtered.slice(0, 36),
      total: filtered.length,
      aiSuggestion,
      layers: {
        databaseCount: filtered.length,
        aiSupplementUsed: Boolean(aiSuggestion),
      },
    });
  } catch (error) {
    console.error("GET /api/recipes/recommendations failed", error);
    return NextResponse.json({ error: "Failed to load recommendations" }, { status: 500 });
  }
}
