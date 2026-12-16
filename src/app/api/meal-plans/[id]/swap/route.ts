import { db } from "@/db";
import { mealPlanItems, mealPlans } from "@/db/schema";
import { normalizeProfile } from "@/lib/diet/rules";
import { filterEligibleRecipesForPlanner } from "@/lib/meal-plan/planner";
import { resolveRecipeImage } from "@/lib/recipes/images";
import { getAllRecipesWithDetails } from "@/lib/recipes/service";
import { getUserContext } from "@/lib/user";
import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

const schema = z.object({
  itemId: z.number().int().positive(),
  replacementRecipeId: z.number().int().positive().optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await getUserContext();
    const { id } = await context.params;
    const planId = Number(id);
    const body = schema.parse(await request.json());

    const [plan] = await db
      .select()
      .from(mealPlans)
      .where(and(eq(mealPlans.id, planId), eq(mealPlans.userId, ctx.user.id)))
      .limit(1);

    if (!plan) return NextResponse.json({ error: "Meal plan not found" }, { status: 404 });

    const allPlanItems = await db
      .select()
      .from(mealPlanItems)
      .where(eq(mealPlanItems.mealPlanId, planId));

    const target = allPlanItems.find((i) => i.id === body.itemId);
    if (!target) return NextResponse.json({ error: "Meal slot not found" }, { status: 404 });

    const allRecipes = await getAllRecipesWithDetails();
    const eligible = filterEligibleRecipesForPlanner({
      recipes: allRecipes,
      pantry: ctx.pantry.map((p) => ({
        canonicalName: p.canonicalName,
        name: p.name,
        quantity: p.quantity,
        unit: p.unit,
        expiryDate: p.expiryDate,
        purchasePrice: p.purchasePrice,
      })),
      dietProfile: normalizeProfile(ctx.preferences?.dietPreferences ?? null),
      allergies: ctx.preferences?.allergies ?? [],
      intolerances: ctx.preferences?.intolerances ?? [],
      dislikedIngredients: ctx.preferences?.dislikedIngredients ?? [],
      healthConditions: ctx.preferences?.healthConditions ?? [],
      preferredCuisines: ctx.preferences?.cuisinePreferences ?? [],
      maxCookingTime: ctx.preferences?.maxCookingTime ?? 45,
      householdSize: plan.householdSize,
      dailyCalorieTarget: plan.dailyCalorieTarget,
      excludeRecipeIds: target.recipeId ? [target.recipeId] : [],
    });

    let chosen = body.replacementRecipeId
      ? eligible.find((e) => e.recipe.id === body.replacementRecipeId)
      : undefined;

    if (!chosen) {
      const sameSlot = eligible.filter(
        (e) => e.recipe.mealType.toLowerCase() === target.mealSlot.toLowerCase(),
      );
      const pool = sameSlot.length > 0 ? sameSlot : eligible;
      const usedInPlan = new Set(allPlanItems.map((i) => i.recipeId).filter(Boolean));
      const fresh = pool.filter((e) => !usedInPlan.has(e.recipe.id));
      const pickPool = fresh.length > 0 ? fresh : pool;
      chosen = pickPool[Math.floor(Math.random() * Math.min(pickPool.length, 5))] ?? eligible[0];
    }

    if (!chosen) {
      return NextResponse.json({ error: "No alternative compliant recipes found" }, { status: 404 });
    }

    const r = chosen.recipe;
    const n = chosen.nutrition;
    const [updated] = await db
      .update(mealPlanItems)
      .set({
        recipeId: r.id,
        completed: false,
        completedAt: null,
        recipeSnapshot: {
          name: r.name,
          description: r.description,
          cuisine: r.cuisine,
          region: r.region ?? null,
          totalTime: r.totalTime,
          difficulty: r.difficulty,
          servings: r.servings,
          image: resolveRecipeImage({ id: r.id, name: r.name, cuisine: r.cuisine, image: r.image }),
          dietaryTags: r.dietaryTags,
          nutrition: {
            calories: n.calories,
            protein: n.protein,
            carbs: n.carbs,
            fat: n.fat,
            fiber: n.fiber,
            sugar: n.sugar,
            sodium: n.sodium,
          },
          ingredients: r.ingredients.map((i) => ({
            name: i.name,
            canonicalName: i.canonicalName,
            quantity: i.quantity,
            unit: i.unit,
            optional: i.optional,
          })),
          instructions: r.instructions.map((s) => s.instruction),
        },
      })
      .where(eq(mealPlanItems.id, target.id))
      .returning();

    return NextResponse.json({ item: updated });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.flatten() }, { status: 400 });
    }
    console.error("POST /api/meal-plans/[id]/swap failed", error);
    return NextResponse.json({ error: "Failed to swap meal" }, { status: 500 });
  }
}
