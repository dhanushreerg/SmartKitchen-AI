import { db } from "@/db";
import { pantryItems } from "@/db/schema";
import { normalizeIngredientInput } from "@/lib/ingredients/normalize";
import { ensureDemoUser } from "@/lib/user";
import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

const updateSchema = z.object({
  name: z.string().min(1).optional(),
  quantity: z.number().positive().optional(),
  unit: z.string().optional(),
  category: z.string().optional(),
  expiryDate: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
});

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await ensureDemoUser();
    const { id } = await context.params;
    const itemId = Number(id);
    const body = updateSchema.parse(await request.json());

    const [existing] = await db
      .select()
      .from(pantryItems)
      .where(and(eq(pantryItems.id, itemId), eq(pantryItems.userId, user.id)))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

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
        expiryDate:
          body.expiryDate !== undefined ? body.expiryDate : existing.expiryDate,
        notes: body.notes !== undefined ? body.notes : existing.notes,
        updatedAt: new Date(),
      })
      .where(eq(pantryItems.id, itemId))
      .returning();

    return NextResponse.json({ item: updated });
  } catch (error) {
    console.error(error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.flatten() }, { status: 400 });
    }
    return NextResponse.json({ error: "Failed to update" }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await ensureDemoUser();
    const { id } = await context.params;
    const itemId = Number(id);

    await db
      .delete(pantryItems)
      .where(and(eq(pantryItems.id, itemId), eq(pantryItems.userId, user.id)));

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Failed to delete" }, { status: 500 });
  }
}
