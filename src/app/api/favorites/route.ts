import { db } from "@/db";
import { cookingHistory, favoriteRecipes, recipeImageJobs, recipes } from "@/db/schema";
import { deriveImageStatus } from "@/lib/recipes/image-jobs";
import { ensureDemoUser } from "@/lib/user";
import { and, eq, inArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await ensureDemoUser();
    const favs = await db
      .select()
      .from(favoriteRecipes)
      .where(eq(favoriteRecipes.userId, user.id));

    if (favs.length === 0) return NextResponse.json({ favorites: [] });

    const recipeRows = await db
      .select()
      .from(recipes)
      .where(
        inArray(
          recipes.id,
          favs.map((f) => f.recipeId),
        ),
      );

    return NextResponse.json({
      favorites: recipeRows.map((r) => ({
        ...r,
        favoritedAt: favs.find((f) => f.recipeId === r.id)?.createdAt,
      })),
    });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Failed to load favorites" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await ensureDemoUser();
    const body = z
      .object({
        recipeId: z.number(),
        action: z.enum(["favorite", "unfavorite", "cooked", "liked", "disliked"]).default("favorite"),
      })
      .parse(await request.json());

    if (body.action === "favorite") {
      await db
        .insert(favoriteRecipes)
        .values({ userId: user.id, recipeId: body.recipeId })
        .onConflictDoNothing();
      await db.insert(cookingHistory).values({
        userId: user.id,
        recipeId: body.recipeId,
        action: "liked",
      });
    } else if (body.action === "unfavorite") {
      await db
        .delete(favoriteRecipes)
        .where(
          and(
            eq(favoriteRecipes.userId, user.id),
            eq(favoriteRecipes.recipeId, body.recipeId),
          ),
        );
    } else {
      await db.insert(cookingHistory).values({
        userId: user.id,
        recipeId: body.recipeId,
        action: body.action,
        rating: body.action === "liked" ? 5 : body.action === "disliked" ? 1 : 4,
      });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Failed to update favorite" }, { status: 500 });
  }
}
