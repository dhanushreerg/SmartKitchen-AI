import { db } from "@/db";
import { cookingHistory, inventoryTransactions, pantryItems } from "@/db/schema";
import { areUnitsCompatible, canonicalizeIngredientName, convertQuantity } from "@/lib/ingredients/normalize";
import { ensureDemoUser } from "@/lib/user";
import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

const itemSchema = z.object({
  pantryItemId: z.number().int().positive().optional(),
  name: z.string().min(1),
  quantity: z.number().positive(),
  unit: z.string().default("count"),
});

const schema = z.object({
  items: z.array(itemSchema).min(1),
  recipeId: z.number().int().positive().optional(),
  notes: z.string().nullable().optional(),
});

export async function POST(request: Request) {
  try {
    const user = await ensureDemoUser();
    const body = schema.parse(await request.json());

    const results = [];
    for (const entry of body.items) {
      const canonical = canonicalizeIngredientName(entry.name);
      const candidates = entry.pantryItemId
        ? await db
            .select()
            .from(pantryItems)
            .where(and(eq(pantryItems.id, entry.pantryItemId), eq(pantryItems.userId, user.id)))
        : await db
            .select()
            .from(pantryItems)
            .where(and(eq(pantryItems.userId, user.id), eq(pantryItems.canonicalName, canonical)));

      const match = candidates[0];
      let remaining = 0;

      if (match) {
        const deduct = areUnitsCompatible(entry.unit, match.unit)
          ? convertQuantity(entry.quantity, entry.unit, match.unit) ?? entry.quantity
          : entry.quantity;
        remaining = Math.max(0, Math.round((match.quantity - deduct) * 100) / 100);
        if (remaining <= 0.01) {
          await db.delete(pantryItems).where(eq(pantryItems.id, match.id));
        } else {
          await db
            .update(pantryItems)
            .set({ quantity: remaining, updatedAt: new Date() })
            .where(eq(pantryItems.id, match.id));
        }
      }

      const [tx] = await db
        .insert(inventoryTransactions)
        .values({
          userId: user.id,
          pantryItemId: remaining > 0.01 ? match?.id ?? null : null,
          canonicalName: canonical,
          itemName: match?.name ?? entry.name,
          transactionType: "consume",
          quantity: entry.quantity,
          unit: entry.unit,
          notes: body.notes ?? "Recorded consumption",
        })
        .returning();

      results.push({ transaction: tx, remainingQuantity: remaining });
    }

    if (body.recipeId) {
      await db.insert(cookingHistory).values({
        userId: user.id,
        recipeId: body.recipeId,
        action: "cooked",
      });
    }

    return NextResponse.json({ ok: true, results });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.flatten() }, { status: 400 });
    }
    return NextResponse.json({ error: "Failed to record consumption" }, { status: 500 });
  }
}
