import { db } from "@/db";
import { pantryItems } from "@/db/schema";
import { normalizeIngredientInput } from "@/lib/ingredients/normalize";
import { ensureDemoUser } from "@/lib/user";
import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  name: z.string().min(1),
  quantity: z.number().positive().optional(),
  unit: z.string().optional(),
  category: z.string().optional(),
  expiryDate: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
});

export async function GET() {
  try {
    const user = await ensureDemoUser();
    const items = await db
      .select()
      .from(pantryItems)
      .where(eq(pantryItems.userId, user.id));
    return NextResponse.json({ items });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Failed to load pantry" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await ensureDemoUser();
    const body = await request.json();

    // Support bulk add
    if (Array.isArray(body.items)) {
      const created = [];
      for (const raw of body.items) {
        const parsed = createSchema.parse(raw);
        const norm = normalizeIngredientInput(parsed);
        const [item] = await db
          .insert(pantryItems)
          .values({
            userId: user.id,
            name: norm.name,
            canonicalName: norm.canonicalName,
            quantity: norm.quantity,
            unit: norm.unit,
            category: norm.category,
            expiryDate: parsed.expiryDate ?? null,
            notes: parsed.notes ?? null,
            updatedAt: new Date(),
          })
          .returning();
        created.push(item);
      }
      return NextResponse.json({ items: created }, { status: 201 });
    }

    const parsed = createSchema.parse(body);
    const norm = normalizeIngredientInput(parsed);

    // Merge with existing same canonical + unit
    const existing = await db
      .select()
      .from(pantryItems)
      .where(
        and(
          eq(pantryItems.userId, user.id),
          eq(pantryItems.canonicalName, norm.canonicalName),
        ),
      );

    const sameUnit = existing.find((e) => e.unit === norm.unit);
    if (sameUnit) {
      const [updated] = await db
        .update(pantryItems)
        .set({
          quantity: sameUnit.quantity + norm.quantity,
          expiryDate: parsed.expiryDate ?? sameUnit.expiryDate,
          updatedAt: new Date(),
        })
        .where(eq(pantryItems.id, sameUnit.id))
        .returning();
      return NextResponse.json({ item: updated });
    }

    const [item] = await db
      .insert(pantryItems)
      .values({
        userId: user.id,
        name: norm.name,
        canonicalName: norm.canonicalName,
        quantity: norm.quantity,
        unit: norm.unit,
        category: norm.category,
        expiryDate: parsed.expiryDate ?? null,
        notes: parsed.notes ?? null,
        updatedAt: new Date(),
      })
      .returning();

    return NextResponse.json({ item }, { status: 201 });
  } catch (error) {
    console.error(error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.flatten() }, { status: 400 });
    }
    return NextResponse.json({ error: "Failed to add ingredient" }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    const user = await ensureDemoUser();
    await db.delete(pantryItems).where(eq(pantryItems.userId, user.id));
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Failed to clear pantry" }, { status: 500 });
  }
}
