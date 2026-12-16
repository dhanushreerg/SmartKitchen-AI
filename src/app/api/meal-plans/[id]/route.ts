import { db } from "@/db";
import { cookingHistory, mealPlanItems, mealPlans } from "@/db/schema";
import { ensureDemoUser } from "@/lib/user";
import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  itemId: z.number().int().positive().optional(),
  completed: z.boolean().optional(),
  servings: z.number().int().min(1).max(20).optional(),
  title: z.string().min(1).max(160).optional(),
  status: z.enum(["active", "archived", "completed"]).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await ensureDemoUser();
    const { id } = await context.params;
    const planId = Number(id);
    const body = patchSchema.parse(await request.json());

    const [plan] = await db
      .select()
      .from(mealPlans)
      .where(and(eq(mealPlans.id, planId), eq(mealPlans.userId, user.id)))
      .limit(1);

    if (!plan) {
      return NextResponse.json({ error: "Meal plan not found" }, { status: 404 });
    }

    if (body.itemId) {
      const [item] = await db
        .select()
        .from(mealPlanItems)
        .where(and(eq(mealPlanItems.id, body.itemId), eq(mealPlanItems.mealPlanId, planId)))
        .limit(1);

      if (!item) {
        return NextResponse.json({ error: "Meal item not found" }, { status: 404 });
      }

      const [updatedItem] = await db
        .update(mealPlanItems)
        .set({
          completed: body.completed !== undefined ? body.completed : item.completed,
          completedAt: body.completed ? new Date() : body.completed === false ? null : item.completedAt,
          servings: body.servings ?? item.servings,
        })
        .where(eq(mealPlanItems.id, item.id))
        .returning();

      if (body.completed && item.recipeId) {
        await db.insert(cookingHistory).values({
          userId: user.id,
          recipeId: item.recipeId,
          action: "cooked",
        });
      }

      return NextResponse.json({ item: updatedItem });
    }

    const [updatedPlan] = await db
      .update(mealPlans)
      .set({
        title: body.title ?? plan.title,
        status: body.status ?? plan.status,
        updatedAt: new Date(),
      })
      .where(eq(mealPlans.id, plan.id))
      .returning();

    return NextResponse.json({ plan: updatedPlan });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.flatten() }, { status: 400 });
    }
    return NextResponse.json({ error: "Failed to update meal plan" }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await ensureDemoUser();
    const { id } = await context.params;
    const planId = Number(id);

    await db
      .delete(mealPlans)
      .where(and(eq(mealPlans.id, planId), eq(mealPlans.userId, user.id)));

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Failed to delete meal plan" }, { status: 500 });
  }
}
