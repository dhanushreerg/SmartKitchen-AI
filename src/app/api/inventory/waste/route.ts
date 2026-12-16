import { db } from "@/db";
import { inventoryTransactions, pantryItems } from "@/db/schema";
import { areUnitsCompatible, canonicalizeIngredientName, convertQuantity } from "@/lib/ingredients/normalize";
import { ensureDemoUser } from "@/lib/user";
import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

const schema = z.object({
  pantryItemId: z.number().int().positive().optional(),
  name: z.string().min(1),
  quantity: z.number().positive(),
  unit: z.string().default("count"),
  reason: z.string().max(240).optional(),
});

export async function POST(request: Request) {
  try {
    const user = await ensureDemoUser();
    const body = schema.parse(await request.json());
    const canonical = canonicalizeIngredientName(body.name);

    const candidates = body.pantryItemId
      ? await db
          .select()
          .from(pantryItems)
          .where(and(eq(pantryItems.id, body.pantryItemId), eq(pantryItems.userId, user.id)))
      : await db
          .select()
          .from(pantryItems)
          .where(and(eq(pantryItems.userId, user.id), eq(pantryItems.canonicalName, canonical)));

    const match = candidates[0];
    let unitPrice: number | null = null;
    let totalCost: number | null = null;
    let remaining = 0;

    if (match) {
      if (match.purchasePrice != null && match.quantity > 0) {
        unitPrice = match.purchasePrice / match.quantity;
      }
      const deduct = areUnitsCompatible(body.unit, match.unit)
        ? convertQuantity(body.quantity, body.unit, match.unit) ?? body.quantity
        : body.quantity;
      if (unitPrice != null) totalCost = Math.round(unitPrice * deduct * 100) / 100;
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
        itemName: match?.name ?? body.name,
        transactionType: "waste",
        quantity: body.quantity,
        unit: body.unit,
        unitPrice,
        totalCost,
        notes: body.reason ?? "Marked as spoiled / discarded",
      })
      .returning();

    return NextResponse.json({ ok: true, transaction: tx, remainingQuantity: remaining });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.flatten() }, { status: 400 });
    }
    return NextResponse.json({ error: "Failed to record spoiled item" }, { status: 500 });
  }
}
