import { db } from "@/db";
import { shoppingListItems, shoppingLists } from "@/db/schema";
import {
  canonicalizeIngredientName,
  getIngredientCategory,
} from "@/lib/ingredients/normalize";
import { ensureDemoUser, getUserContext } from "@/lib/user";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

const addSchema = z.object({
  items: z
    .array(
      z.object({
        name: z.string(),
        quantity: z.number().optional(),
        unit: z.string().optional(),
        recipeId: z.number().optional(),
      }),
    )
    .min(1),
});

async function getOrCreateList(userId: number) {
  const [list] = await db
    .select()
    .from(shoppingLists)
    .where(eq(shoppingLists.userId, userId))
    .limit(1);
  if (list) return list;
  const [created] = await db
    .insert(shoppingLists)
    .values({ userId, name: "My Shopping List" })
    .returning();
  return created;
}

export async function GET() {
  try {
    const ctx = await getUserContext();
    const list = ctx.shoppingList ?? (await getOrCreateList(ctx.user.id));
    const items = await db
      .select()
      .from(shoppingListItems)
      .where(eq(shoppingListItems.shoppingListId, list.id));

    const grouped: Record<string, typeof items> = {};
    for (const item of items) {
      const cat = item.category || "other";
      if (!grouped[cat]) grouped[cat] = [];
      grouped[cat].push(item);
    }

    return NextResponse.json({ list, items, grouped });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Failed to load shopping list" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await ensureDemoUser();
    const list = await getOrCreateList(user.id);
    const body = addSchema.parse(await request.json());

    const created = [];
    for (const raw of body.items) {
      const canonical = canonicalizeIngredientName(raw.name);
      const [item] = await db
        .insert(shoppingListItems)
        .values({
          shoppingListId: list.id,
          name: raw.name,
          canonicalName: canonical,
          quantity: raw.quantity ?? 1,
          unit: raw.unit ?? "count",
          category: getIngredientCategory(canonical),
          completed: false,
          recipeId: raw.recipeId ?? null,
        })
        .returning();
      created.push(item);
    }

    return NextResponse.json({ items: created }, { status: 201 });
  } catch (error) {
    console.error(error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.flatten() }, { status: 400 });
    }
    return NextResponse.json({ error: "Failed to add items" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = z
      .object({
        id: z.number(),
        completed: z.boolean().optional(),
        quantity: z.number().optional(),
      })
      .parse(await request.json());

    const [updated] = await db
      .update(shoppingListItems)
      .set({
        ...(body.completed !== undefined ? { completed: body.completed } : {}),
        ...(body.quantity !== undefined ? { quantity: body.quantity } : {}),
      })
      .where(eq(shoppingListItems.id, body.id))
      .returning();

    return NextResponse.json({ item: updated });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Failed to update item" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = Number(searchParams.get("id"));
    const clearCompleted = searchParams.get("clearCompleted") === "true";

    if (clearCompleted) {
      const ctx = await getUserContext();
      if (!ctx.shoppingList) return NextResponse.json({ ok: true });
      const items = await db
        .select()
        .from(shoppingListItems)
        .where(eq(shoppingListItems.shoppingListId, ctx.shoppingList.id));
      for (const item of items.filter((i) => i.completed)) {
        await db.delete(shoppingListItems).where(eq(shoppingListItems.id, item.id));
      }
      return NextResponse.json({ ok: true });
    }

    if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
    await db.delete(shoppingListItems).where(eq(shoppingListItems.id, id));
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Failed to delete" }, { status: 500 });
  }
}
