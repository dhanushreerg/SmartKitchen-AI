import { db } from "@/db";
import { inventoryTransactions, pantryItems } from "@/db/schema";
import { normalizeIngredientInput } from "@/lib/ingredients/normalize";
import { ensureDemoUser } from "@/lib/user";
import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  name: z.string().min(1),
  quantity: z.number().positive().optional(),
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

export async function GET() {
  try {
    const user = await ensureDemoUser();
    const items = await db
      .select()
      .from(pantryItems)
      .where(eq(pantryItems.userId, user.id));

    const transactions = await db
      .select()
      .from(inventoryTransactions)
      .where(eq(inventoryTransactions.userId, user.id))
      .orderBy(desc(inventoryTransactions.occurredAt))
      .limit(40);

    return NextResponse.json({ items, transactions });
  } catch {
    return NextResponse.json({ error: "Failed to load inventory" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await ensureDemoUser();
    const body = createSchema.parse(await request.json());
    const norm = normalizeIngredientInput({
      name: body.name,
      quantity: body.quantity,
      unit: body.unit,
      category: body.category,
    });

    const today = new Date().toISOString().slice(0, 10);
    const [item] = await db
      .insert(pantryItems)
      .values({
        userId: user.id,
        name: norm.name,
        canonicalName: norm.canonicalName,
        quantity: norm.quantity,
        unit: norm.unit,
        category: norm.category,
        expiryDate: body.expiryDate ?? null,
        purchaseDate: body.purchaseDate ?? today,
        storageType: body.storageType ?? "refrigerated",
        purchasePrice: body.purchasePrice ?? null,
        supplier: body.supplier ?? null,
        dailyConsumptionRate: body.dailyConsumptionRate ?? null,
        notes: body.notes ?? null,
        updatedAt: new Date(),
      })
      .returning();

    await db.insert(inventoryTransactions).values({
      userId: user.id,
      pantryItemId: item.id,
      canonicalName: item.canonicalName,
      itemName: item.name,
      transactionType: "purchase",
      quantity: item.quantity,
      unit: item.unit,
      unitPrice:
        body.purchasePrice != null && item.quantity > 0
          ? body.purchasePrice / item.quantity
          : null,
      totalCost: body.purchasePrice ?? null,
      notes: body.supplier ? `Purchased from ${body.supplier}` : "Added to kitchen inventory",
    });

    return NextResponse.json({ item }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.flatten() }, { status: 400 });
    }
    return NextResponse.json({ error: "Failed to add inventory item" }, { status: 500 });
  }
}
