import { db } from "@/db";
import { inventoryTransactions, kitchenIntelligenceFeedback, pantryItems } from "@/db/schema";
import { ensureDemoUser } from "@/lib/user";
import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

const schema = z.object({
  actionId: z.string().min(1),
  actionType: z.string().min(1),
  recommendationTitle: z.string().min(1),
  feedback: z.enum(["followed", "chose_other", "purchased_anyway", "no_longer_have"]),
  affectedIngredients: z.array(z.string()).default([]),
  ingredientsToConsume: z
    .array(z.object({ canonicalName: z.string(), quantity: z.number().positive(), unit: z.string() }))
    .optional(),
});

export async function POST(request: Request) {
  try {
    const user = await ensureDemoUser();
    const body = schema.parse(await request.json());

    const [saved] = await db
      .insert(kitchenIntelligenceFeedback)
      .values({
        userId: user.id,
        actionId: body.actionId,
        actionType: body.actionType,
        recommendationTitle: body.recommendationTitle,
        feedback: body.feedback,
        affectedIngredients: body.affectedIngredients,
        metadata: { ingredientsToConsume: body.ingredientsToConsume ?? [] },
      })
      .returning();

    // Act on actual feedback so subsequent predictions immediately reflect reality!
    if (body.feedback === "followed" && body.ingredientsToConsume?.length) {
      for (const ing of body.ingredientsToConsume) {
        const [item] = await db
          .select()
          .from(pantryItems)
          .where(and(eq(pantryItems.userId, user.id), eq(pantryItems.canonicalName, ing.canonicalName)))
          .limit(1);
        if (item) {
          const remaining = Math.max(0, Math.round((item.quantity - ing.quantity) * 100) / 100);
          if (remaining <= 0.01) {
            await db.delete(pantryItems).where(eq(pantryItems.id, item.id));
          } else {
            await db
              .update(pantryItems)
              .set({ quantity: remaining, updatedAt: new Date() })
              .where(eq(pantryItems.id, item.id));
          }
          await db.insert(inventoryTransactions).values({
            userId: user.id,
            pantryItemId: remaining > 0.01 ? item.id : null,
            canonicalName: item.canonicalName,
            itemName: item.name,
            transactionType: "consume",
            quantity: ing.quantity,
            unit: ing.unit,
            notes: `Followed recommendation: ${body.recommendationTitle}`,
          });
        }
      }
    } else if (body.feedback === "no_longer_have" && body.affectedIngredients.length > 0) {
      for (const canonical of body.affectedIngredients) {
        await db
          .delete(pantryItems)
          .where(and(eq(pantryItems.userId, user.id), eq(pantryItems.canonicalName, canonical)));
      }
    }

    return NextResponse.json({
      ok: true,
      feedback: saved,
      message: "Feedback recorded — Chef Pip updated your kitchen predictions.",
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.flatten() }, { status: 400 });
    }
    return NextResponse.json({ error: "Failed to save feedback" }, { status: 500 });
  }
}
