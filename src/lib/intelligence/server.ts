import { db } from "@/db";
import {
  inventoryTransactions,
  kitchenIntelligenceFeedback,
  mealPlanItems,
  mealPlans,
} from "@/db/schema";
import { seedDatabase } from "@/db/seed";
import { normalizeProfile } from "@/lib/diet/rules";
import {
  buildKitchenIntelligenceReport,
  type DecisionWeights,
} from "@/lib/intelligence/engine";
import { getAllRecipesWithDetails } from "@/lib/recipes/service";
import { getUserContext } from "@/lib/user";
import { and, desc, eq } from "drizzle-orm";

export async function generateLiveIntelligenceReport(options?: {
  windowDays?: number;
  weights?: Partial<DecisionWeights>;
}) {
  await seedDatabase(false).catch(() => null);
  const ctx = await getUserContext();
  const [allRecipes, transactions, feedbackRows, activePlans] = await Promise.all([
    getAllRecipesWithDetails(),
    db
      .select()
      .from(inventoryTransactions)
      .where(eq(inventoryTransactions.userId, ctx.user.id))
      .orderBy(desc(inventoryTransactions.occurredAt))
      .limit(150),
    db
      .select()
      .from(kitchenIntelligenceFeedback)
      .where(eq(kitchenIntelligenceFeedback.userId, ctx.user.id))
      .orderBy(desc(kitchenIntelligenceFeedback.createdAt))
      .limit(50),
    db
      .select()
      .from(mealPlans)
      .where(and(eq(mealPlans.userId, ctx.user.id), eq(mealPlans.status, "active")))
      .limit(1),
  ]);

  const plannedIngredients: Array<{ canonicalName: string; quantity: number; unit: string }> = [];
  if (activePlans[0]) {
    const items = await db
      .select()
      .from(mealPlanItems)
      .where(eq(mealPlanItems.mealPlanId, activePlans[0].id));
    for (const item of items) {
      if (item.completed) continue;
      for (const ing of item.recipeSnapshot.ingredients ?? []) {
        if (ing.optional) continue;
        plannedIngredients.push({
          canonicalName: ing.canonicalName,
          quantity: ing.quantity,
          unit: ing.unit,
        });
      }
    }
  }

  return {
    userId: ctx.user.id,
    report: buildKitchenIntelligenceReport({
      inventory: ctx.pantry.map((p) => ({
        id: p.id,
        name: p.name,
        canonicalName: p.canonicalName,
        quantity: p.quantity,
        unit: p.unit,
        category: p.category,
        expiryDate: p.expiryDate,
        purchaseDate: p.purchaseDate,
        storageType: p.storageType,
        purchasePrice: p.purchasePrice,
        supplier: p.supplier,
        dailyConsumptionRate: p.dailyConsumptionRate,
      })),
      transactions: transactions.map((t) => ({
        canonicalName: t.canonicalName,
        transactionType: t.transactionType,
        quantity: t.quantity,
        unit: t.unit,
        unitPrice: t.unitPrice,
        totalCost: t.totalCost,
        occurredAt: t.occurredAt,
      })),
      feedbackHistory: feedbackRows.map((f) => ({
        actionType: f.actionType,
        feedback: f.feedback,
        affectedIngredients: f.affectedIngredients ?? [],
        createdAt: f.createdAt,
      })),
      recipes: allRecipes,
      dietProfile: normalizeProfile(ctx.preferences?.dietPreferences ?? null),
      allergies: ctx.preferences?.allergies ?? [],
      intolerances: ctx.preferences?.intolerances ?? [],
      dislikedIngredients: ctx.preferences?.dislikedIngredients ?? [],
      healthConditions: ctx.preferences?.healthConditions ?? [],
      householdSize: ctx.preferences?.householdSize ?? 2,
      plannedIngredients,
      windowDays: options?.windowDays ?? 7,
      weights: options?.weights,
    }),
  };
}
