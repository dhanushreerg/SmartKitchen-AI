import { db } from "@/db";
import { pantryItems } from "@/db/schema";
import { normalizeIngredientInput } from "@/lib/ingredients/normalize";
import { ensureDemoUser } from "@/lib/user";
import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  name: z.string().min(1).optional(),
  quantity: z.number().min(0).optional(),
  unit: z.string().optional(),
  category: z.string().optional(),
  expiryDate: z.string().nullable().optional(),
  purchaseDate: z.string().nullable().optional(),
  storageType: z.enum(["refrigerated", "freezer", "pantry", "counter"]).optional(),
  purchasePrice: z.number().min(0).nullable().optional(),
  supplier: z.string().max(120).nullable().optional(),
  dailyConsumptionRate: z.number().positive().nullable().optional(),
  notes: z.string().nullable().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await ensureDemoUser();
    const { id } = await context.params;
    const itemId = Number(id);
    const body = patchSchema.parse(await request.json());

    const [existing] = await db
      .select()
      .from(pantryItems)
      .where(and(eq(pantryItems.id, itemId), eq(pantryItems.userId, user.id)))
      .limit(1);

    if (!existing) return NextResponse.json({ error: "Item not found" }, { status: 404 });

    const norm = body.name
      ? normalizeIngredientInput({
          name: body.name,
          quantity: body.quantity,
          unit: body.unit,
          category: body.category,
        })
      : null;

    const [updated] = await db
      .update(pantryItems)
      .set({
        name: norm?.name ?? existing.name,
        canonicalName: norm?.canonicalName ?? existing.canonicalName,
        quantity: body.quantity ?? existing.quantity,
        unit: body.unit ?? existing.unit,
        category: body.category ?? existing.category,
        expiryDate: body.expiryDate !== undefined ? body.expiryDate : existing.expiryDate,
        purchaseDate: body.purchaseDate !== undefined ? body.purchaseDate : existing.purchaseDate,
        storageType: body.storageType ?? existing.storageType,
        purchasePrice: body.purchasePrice !== undefined ? body.purchasePrice : existing.purchasePrice,
        supplier: body.supplier !== undefined ? body.supplier : existing.supplier,
        dailyConsumptionRate:
          body.dailyConsumptionRate !== undefined
            ? body.dailyConsumptionRate
            : existing.dailyConsumptionRate,
        notes: body.notes !== undefined ? body.notes : existing.notes,
        updatedAt: new Date(),
      })
      .where(eq(pantryItems.id, itemId))
      .returning();

    return NextResponse.json({ item: updated });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.flatten() }, { status: 400 });
    }
    return NextResponse.json({ error: "Failed to update inventory item" }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await ensureDemoUser();
    const { id } = await context.params;
    await db
      .delete(pantryItems)
      .where(and(eq(pantryItems.id, Number(id)), eq(pantryItems.userId, user.id)));
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Failed to delete inventory item" }, { status: 500 });
  }
}
