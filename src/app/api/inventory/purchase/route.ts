import { db } from "@/db";
import { inventoryTransactions, pantryItems } from "@/db/schema";
import { areUnitsCompatible, convertQuantity, normalizeIngredientInput } from "@/lib/ingredients/normalize";
import { ensureDemoUser } from "@/lib/user";
import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

const schema = z.object({
  name: z.string().min(1),
  quantity: z.number().positive(),
  unit: z.string().optional(),
  totalCost: z.number().min(0).nullable().optional(),
  expiryDate: z.string().nullable().optional(),
  storageType: z.enum(["refrigerated", "freezer", "pantry", "counter"]).optional(),
  supplier: z.string().max(120).nullable().optional(),
  notes: z.string().nullable().optional(),
});

export async function POST(request: Request) {
  try {
    const user = await ensureDemoUser();
    const body = schema.parse(await request.json());
    const norm = normalizeIngredientInput({ name: body.name, quantity: body.quantity, unit: body.unit });
    const today = new Date().toISOString().slice(0, 10);

    const existing = await db
      .select()
      .from(pantryItems)
      .where(and(eq(pantryItems.userId, user.id), eq(pantryItems.canonicalName, norm.canonicalName)));

    const compatible = existing.find((e) => areUnitsCompatible(norm.unit, e.unit));
    let pantryItem;

    if (compatible) {
      const addedQty = convertQuantity(norm.quantity, norm.unit, compatible.unit) ?? norm.quantity;
      const newQty = Math.round((compatible.quantity + addedQty) * 100) / 100;
      const newPrice =
        body.totalCost != null
          ? (compatible.purchasePrice ?? 0) + body.totalCost
          : compatible.purchasePrice;
      const [updated] = await db
        .update(pantryItems)
        .set({
          quantity: newQty,
          purchasePrice: newPrice,
          purchaseDate: today,
          expiryDate: body.expiryDate ?? compatible.expiryDate,
          storageType: body.storageType ?? compatible.storageType,
          supplier: body.supplier ?? compatible.supplier,
          updatedAt: new Date(),
        })
        .where(eq(pantryItems.id, compatible.id))
        .returning();
      pantryItem = updated;
    } else {
      const [created] = await db
        .insert(pantryItems)
        .values({
          userId: user.id,
          name: norm.name,
          canonicalName: norm.canonicalName,
          quantity: norm.quantity,
          unit: norm.unit,
          category: norm.category,
          expiryDate: body.expiryDate ?? null,
          purchaseDate: today,
          storageType: body.storageType ?? "refrigerated",
          purchasePrice: body.totalCost ?? null,
          supplier: body.supplier ?? null,
          notes: body.notes ?? null,
          updatedAt: new Date(),
        })
        .returning();
      pantryItem = created;
    }

    const [tx] = await db
      .insert(inventoryTransactions)
      .values({
        userId: user.id,
        pantryItemId: pantryItem.id,
        canonicalName: norm.canonicalName,
        itemName: norm.name,
        transactionType: "purchase",
        quantity: norm.quantity,
        unit: norm.unit,
        unitPrice: body.totalCost != null ? body.totalCost / norm.quantity : null,
        totalCost: body.totalCost ?? null,
        notes: body.notes ?? (body.supplier ? `Bought at ${body.supplier}` : "Recorded purchase"),
      })
      .returning();

    return NextResponse.json({ item: pantryItem, transaction: tx }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.flatten() }, { status: 400 });
    }
    return NextResponse.json({ error: "Failed to record purchase" }, { status: 500 });
  }
}
