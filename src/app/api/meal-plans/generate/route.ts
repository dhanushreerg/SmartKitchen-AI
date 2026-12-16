import { db } from "@/db";
import {
  mealPlanItems,
  mealPlans,
  userNutritionProfiles,
} from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { normalizeProfile } from "@/lib/diet/rules";
import { generateWeeklyMealPlan } from "@/lib/meal-plan/planner";
import { getAllRecipesWithDetails } from "@/lib/recipes/service";
import { getUserContext } from "@/lib/user";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

const schema = z
  .object({
    householdSize: z.number().int().min(1).max(20).optional(),
    dailyCalorieTarget: z.number().int().min(1100).max(5000).optional(),
    maxCookingTime: z.number().int().min(10).max(180).optional(),
    preferredCuisines: z.array(z.string()).optional(),
    dailyBudgetInr: z.number().min(0).max(50000).nullable().optional(),
  })
  .optional();

export async function POST(request: Request) {
  try {
    await seedDatabase(false).catch(() => null);
    const body = schema.parse(await request.json().catch(() => ({})));
    const ctx = await getUserContext();
    const allRecipes = await getAllRecipesWithDetails();

    const [nutritionProfile] = await db
      .select()
      .from(userNutritionProfiles)
      .where(eq(userNutritionProfiles.userId, ctx.user.id))
      .limit(1);

    const householdSize = body?.householdSize ?? ctx.preferences?.householdSize ?? 2;
    const dailyCalorieTarget =
      body?.dailyCalorieTarget ?? nutritionProfile?.dailyCalories ?? 2000;

    const plan = generateWeeklyMealPlan({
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
      preferredCuisines:
        body?.preferredCuisines ?? ctx.preferences?.cuisinePreferences ?? [],
      maxCookingTime: body?.maxCookingTime ?? ctx.preferences?.maxCookingTime ?? 45,
      householdSize,
      dailyCalorieTarget,
      dailyBudgetInr: body?.dailyBudgetInr ?? ctx.preferences?.dailyBudgetInr ?? null,
    });

    // Archive any previous active plans without deleting them
    await db
      .update(mealPlans)
      .set({ status: "archived", updatedAt: new Date() })
      .where(eq(mealPlans.userId, ctx.user.id));

    const [savedPlan] = await db
      .insert(mealPlans)
      .values({
        userId: ctx.user.id,
        title: plan.title,
        startDate: plan.startDate,
        endDate: plan.endDate,
        householdSize: plan.householdSize,
        dailyCalorieTarget: plan.dailyCalorieTarget,
        status: "active",
        summary: {
          shoppingList: plan.shoppingList,
          reuseSuggestions: plan.reuseSuggestions,
          estimatedWeeklyCostInr: plan.estimatedWeeklyCostInr,
          costNote: plan.costNote,
        },
      })
      .returning();

    const insertedItems = [];
    for (const item of plan.items) {
      const [row] = await db
        .insert(mealPlanItems)
        .values({
          mealPlanId: savedPlan.id,
          dayOfWeek: item.dayOfWeek,
          dayIndex: item.dayIndex,
          mealSlot: item.mealSlot,
          recipeId: item.recipeId,
          recipeSnapshot: item.recipeSnapshot,
          servings: item.servings,
          completed: false,
        })
        .returning();
      insertedItems.push(row);
    }

    return NextResponse.json(
      {
        plan: { ...savedPlan, items: insertedItems },
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.flatten() }, { status: 400 });
    }
    console.error("POST /api/meal-plans/generate failed", error);
    return NextResponse.json({ error: "Failed to generate weekly meal plan" }, { status: 500 });
  }
}
