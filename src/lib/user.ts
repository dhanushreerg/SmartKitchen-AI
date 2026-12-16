import { db } from "@/db";
import {
  cookingHistory,
  favoriteRecipes,
  pantryItems,
  shoppingListItems,
  shoppingLists,
  userPreferences,
  users,
} from "@/db/schema";
import { DEFAULT_SCORE_WEIGHTS } from "@/types";
import { eq } from "drizzle-orm";

const DEMO_USER_EMAIL = "demo@smartkitchen.ai";

export async function ensureDemoUser() {
  const existing = await db
    .select()
    .from(users)
    .where(eq(users.email, DEMO_USER_EMAIL))
    .limit(1);

  if (existing[0]) {
    const prefs = await db
      .select()
      .from(userPreferences)
      .where(eq(userPreferences.userId, existing[0].id))
      .limit(1);

    if (!prefs[0]) {
      await db.insert(userPreferences).values({
        userId: existing[0].id,
        scoreWeights: DEFAULT_SCORE_WEIGHTS,
      });
    }

    const lists = await db
      .select()
      .from(shoppingLists)
      .where(eq(shoppingLists.userId, existing[0].id))
      .limit(1);

    if (!lists[0]) {
      await db.insert(shoppingLists).values({
        userId: existing[0].id,
        name: "My Shopping List",
      });
    }

    return existing[0];
  }

  const [user] = await db
    .insert(users)
    .values({
      name: "Demo Chef",
      email: DEMO_USER_EMAIL,
    })
    .returning();

  await db.insert(userPreferences).values({
    userId: user.id,
    diet: "no_preference",
    cuisinePreferences: ["indian", "italian", "american"],
    cookingSkill: "beginner",
    maxCookingTime: 45,
    preferredMeal: "any",
    equipment: ["stove", "oven", "microwave", "blender", "pressure cooker"],
    scoreWeights: DEFAULT_SCORE_WEIGHTS,
  });

  await db.insert(shoppingLists).values({
    userId: user.id,
    name: "My Shopping List",
  });

  return user;
}

export async function getUserContext() {
  const user = await ensureDemoUser();

  const [prefs] = await db
    .select()
    .from(userPreferences)
    .where(eq(userPreferences.userId, user.id))
    .limit(1);

  const pantry = await db
    .select()
    .from(pantryItems)
    .where(eq(pantryItems.userId, user.id));

  const [list] = await db
    .select()
    .from(shoppingLists)
    .where(eq(shoppingLists.userId, user.id))
    .limit(1);

  const shopping = list
    ? await db
        .select()
        .from(shoppingListItems)
        .where(eq(shoppingListItems.shoppingListId, list.id))
    : [];

  const favorites = await db
    .select()
    .from(favoriteRecipes)
    .where(eq(favoriteRecipes.userId, user.id));

  const history = await db
    .select()
    .from(cookingHistory)
    .where(eq(cookingHistory.userId, user.id));

  return {
    user,
    preferences: prefs,
    pantry,
    shoppingList: list,
    shoppingItems: shopping,
    favorites,
    history,
  };
}

export async function getInteractionBoosts(userId: number): Promise<Record<number, number>> {
  const history = await db
    .select()
    .from(cookingHistory)
    .where(eq(cookingHistory.userId, userId));

  const favorites = await db
    .select()
    .from(favoriteRecipes)
    .where(eq(favoriteRecipes.userId, userId));

  const boosts: Record<number, number> = {};

  for (const fav of favorites) {
    boosts[fav.recipeId] = (boosts[fav.recipeId] ?? 0) + 3;
  }

  for (const h of history) {
    const add =
      h.action === "cooked" ? 4 : h.action === "liked" ? 3 : h.action === "viewed" ? 0.5 : 0;
    const penalty = h.action === "disliked" ? -5 : 0;
    boosts[h.recipeId] = (boosts[h.recipeId] ?? 0) + add + penalty;
    if (h.rating && h.rating >= 4) boosts[h.recipeId] += 2;
  }

  // Cap boosts so personalization never overpowers ingredient matching
  for (const key of Object.keys(boosts)) {
    const id = Number(key);
    boosts[id] = Math.max(-5, Math.min(8, boosts[id]));
  }

  return boosts;
}
