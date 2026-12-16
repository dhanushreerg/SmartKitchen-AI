
import { db } from "@/db";
import {
  ingredientSubstitutions,
  ingredients,
  recipeIngredients,
  recipeInstructions,
  recipes,
  userPreferences,
  users,
} from "@/db/schema";
import { SEED_INGREDIENT_CATALOG, SEED_RECIPES } from "@/db/seed-data";
import { INDIAN_REGIONAL_RECIPES } from "@/lib/recipes/indian-regional-seed";
import {
  getDefaultUnit,
  getIngredientCategory,
} from "@/lib/ingredients/normalize";
import { SUBSTITUTION_RULES } from "@/lib/substitutions/knowledge";
import { syncRecipeImages } from "@/lib/recipes/image-sync";
import { verifiedImageForRecipe } from "@/lib/recipes/recipe-image-manifest";
import { DEFAULT_SCORE_WEIGHTS } from "@/types";
import { sql } from "drizzle-orm";

const ALL_CURATED_RECIPES = [
  ...SEED_RECIPES.map((r) => ({
    ...r,
    region: null as string | null,
    estimatedCostInr: null as number | null,
  })),
  ...INDIAN_REGIONAL_RECIPES,
];

// Prevent duplicate curated recipe names from causing incorrect updates.
const recipeNames = ALL_CURATED_RECIPES.map((r) =>
  r.name.trim().toLowerCase()
);

if (new Set(recipeNames).size !== recipeNames.length) {
  throw new Error("Duplicate recipe names found in curated recipes.");
}

async function syncCuratedRecipes() {
  return db.transaction(async (tx) => {
    const existingRows = await tx
      .select({ id: recipes.id, name: recipes.name })
      .from(recipes)
      .where(sql`${recipes.isAiGenerated} = false`);

    const existingByName = new Map(
      existingRows.map((row) => [
        row.name.trim().toLowerCase(),
        row.id,
      ])
    );

    const ingredientRows = await tx.select().from(ingredients);

    const ingredientIdByCanonical = new Map(
      ingredientRows.map((item) => [
        item.canonicalName,
        item.id,
      ])
    );

    let inserted = 0;
    let updated = 0;

    for (const recipe of ALL_CURATED_RECIPES) {
      const key = recipe.name.trim().toLowerCase();
      let recipeId = existingByName.get(key);

      const recipeData = {
        name: recipe.name,
        description: recipe.description,
        cuisine: recipe.cuisine,
        region: recipe.region ?? null,
        mealType:
          recipe.mealType === "side" ? "dinner" : recipe.mealType,
        difficulty: recipe.difficulty,
        preparationTime: recipe.preparationTime,
        cookingTime: recipe.cookingTime,
        totalTime: recipe.totalTime,
        servings: recipe.servings,
        dietaryTags: recipe.dietaryTags,
        allergens: recipe.allergens,
        equipment: recipe.equipment,
        image: verifiedImageForRecipe(recipe.name) ?? recipe.image,
        nutrition: recipe.nutrition,
        estimatedCostInr: recipe.estimatedCostInr ?? null,
        spiceLevel: recipe.spiceLevel,
        isAiGenerated: false,
      };

      if (recipeId !== undefined) {
        await tx
          .update(recipes)
          .set(recipeData)
          .where(sql`${recipes.id} = ${recipeId}`);

        updated++;

        // Replace ingredients and instructions for this curated recipe.
        await tx
          .delete(recipeIngredients)
          .where(sql`${recipeIngredients.recipeId} = ${recipeId}`);

        await tx
          .delete(recipeInstructions)
          .where(sql`${recipeInstructions.recipeId} = ${recipeId}`);
      } else {
        const [created] = await tx
          .insert(recipes)
          .values({
            ...recipeData,
            popularity: 65,
          })
          .returning({ id: recipes.id });

        recipeId = created.id;
        existingByName.set(key, recipeId);
        inserted++;
      }

      for (const ing of recipe.ingredients) {
        let ingredientId = ingredientIdByCanonical.get(
          ing.canonicalName
        );

        if (ingredientId === undefined) {
          const [createdIngredient] = await tx
            .insert(ingredients)
            .values({
              name: ing.name,
              canonicalName: ing.canonicalName,
              category: getIngredientCategory(ing.canonicalName),
              defaultUnit: getDefaultUnit(ing.canonicalName),
              perishable: true,
              aliases: [],
            })
            .onConflictDoNothing()
            .returning({ id: ingredients.id });

          if (createdIngredient) {
            ingredientId = createdIngredient.id;
          } else {
            const [existingIngredient] = await tx
              .select({ id: ingredients.id })
              .from(ingredients)
              .where(
                sql`${ingredients.canonicalName} = ${ing.canonicalName}`
              )
              .limit(1);

            ingredientId = existingIngredient?.id;
          }

          if (ingredientId !== undefined) {
            ingredientIdByCanonical.set(
              ing.canonicalName,
              ingredientId
            );
          }
        }

        await tx.insert(recipeIngredients).values({
          recipeId,
          ingredientId: ingredientId ?? null,
          name: ing.name,
          canonicalName: ing.canonicalName,
          quantity: ing.quantity,
          unit: ing.unit,
          optional: ing.optional ?? false,
        });
      }

      for (let i = 0; i < recipe.instructions.length; i++) {
        await tx.insert(recipeInstructions).values({
          recipeId,
          stepNumber: i + 1,
          instruction: recipe.instructions[i],
        });
      }
    }

    return {
      inserted,
      updated,
      total: ALL_CURATED_RECIPES.length,
    };
  });
}

export async function seedDatabase(force = false) {
  const existingRows = await db
    .select({ id: recipes.id, name: recipes.name })
    .from(recipes);

  if (existingRows.length > 0 && !force) {
    const sync = await syncCuratedRecipes();

    await ensureDemoUserOnly();

    const images = await syncRecipeImages().catch((error) => {
      console.error("Recipe image sync skipped:", error);
      return null;
    });

    return {
      seeded: false,
      recipeCount: sync.total,
      inserted: sync.inserted,
      updated: sync.updated,
      imagesCorrected: images?.corrected ?? 0,
    };
  }

  if (force) {
    await db.execute(sql`TRUNCATE TABLE
      detected_ingredients,
      image_scans,
      ai_recipes,
      shopping_list_items,
      shopping_lists,
      cooking_history,
      favorite_recipes,
      recipe_instructions,
      recipe_ingredients,
      recipes,
      pantry_items,
      ingredient_substitutions,
      ingredients,
      user_preferences,
      users
      RESTART IDENTITY CASCADE`);
  }

  // Seed ingredient catalog.
  const unique = [...new Set(SEED_INGREDIENT_CATALOG)];

  for (const name of unique) {
    await db
      .insert(ingredients)
      .values({
        name,
        canonicalName: name,
        category: getIngredientCategory(name),
        defaultUnit: getDefaultUnit(name),
        perishable: ![
          "salt",
          "oil",
          "rice",
          "pasta",
          "flour",
          "cumin",
          "turmeric",
          "garam masala",
        ].includes(name),
        aliases: [],
      })
      .onConflictDoNothing();
  }

  const ingredientRows = await db.select().from(ingredients);

  const ingredientIdByCanonical = new Map(
    ingredientRows.map((i) => [
      i.canonicalName,
      i.id,
    ])
  );

  // Seed substitutions.
  for (const rule of SUBSTITUTION_RULES) {
    await db.insert(ingredientSubstitutions).values({
      ingredientCanonical: rule.ingredient,
      substituteCanonical: rule.substitute,
      ratio: rule.ratio,
      context: rule.contexts?.[0] ?? null,
      effect: rule.effect,
      confidence: rule.confidence,
      notes: rule.notes ?? null,
    });
  }

  // Seed all curated recipes.
  for (const recipe of ALL_CURATED_RECIPES) {
    const [created] = await db
      .insert(recipes)
      .values({
        name: recipe.name,
        description: recipe.description,
        cuisine: recipe.cuisine,
        region: recipe.region ?? null,
        mealType:
          recipe.mealType === "side" ? "dinner" : recipe.mealType,
        difficulty: recipe.difficulty,
        preparationTime: recipe.preparationTime,
        cookingTime: recipe.cookingTime,
        totalTime: recipe.totalTime,
        servings: recipe.servings,
        dietaryTags: recipe.dietaryTags,
        allergens: recipe.allergens,
        equipment: recipe.equipment,
        image: verifiedImageForRecipe(recipe.name) ?? recipe.image,
        nutrition: recipe.nutrition,
        estimatedCostInr: recipe.estimatedCostInr ?? null,
        spiceLevel: recipe.spiceLevel,
        isAiGenerated: false,
        popularity: 40 + Math.floor(Math.random() * 50),
      })
      .returning();

    for (const ing of recipe.ingredients) {
      let ingredientId = ingredientIdByCanonical.get(
        ing.canonicalName
      );

      if (ingredientId === undefined) {
        const [row] = await db
          .insert(ingredients)
          .values({
            name: ing.name,
            canonicalName: ing.canonicalName,
            category: getIngredientCategory(ing.canonicalName),
            defaultUnit: getDefaultUnit(ing.canonicalName),
            perishable: true,
            aliases: [],
          })
          .onConflictDoNothing()
          .returning({ id: ingredients.id });

        if (row) {
          ingredientId = row.id;
          ingredientIdByCanonical.set(ing.canonicalName, row.id);
        } else {
          const [existingIngredient] = await db
            .select({ id: ingredients.id })
            .from(ingredients)
            .where(
              sql`${ingredients.canonicalName} = ${ing.canonicalName}`
            )
            .limit(1);

          ingredientId = existingIngredient?.id;

          if (ingredientId !== undefined) {
            ingredientIdByCanonical.set(
              ing.canonicalName,
              ingredientId
            );
          }
        }
      }

      await db.insert(recipeIngredients).values({
        recipeId: created.id,
        ingredientId: ingredientId ?? null,
        name: ing.name,
        canonicalName: ing.canonicalName,
        quantity: ing.quantity,
        unit: ing.unit,
        optional: ing.optional ?? false,
      });
    }

    for (let i = 0; i < recipe.instructions.length; i++) {
      await db.insert(recipeInstructions).values({
        recipeId: created.id,
        stepNumber: i + 1,
        instruction: recipe.instructions[i],
      });
    }
  }

  await ensureDemoUserOnly();

  const images = await syncRecipeImages().catch((error) => {
    console.error("Recipe image sync skipped:", error);
    return null;
  });

  const count = await db
    .select({ id: recipes.id })
    .from(recipes);

  return {
    seeded: true,
    recipeCount: count.length,
    imagesCorrected: images?.corrected ?? 0,
  };
}

async function ensureDemoUserOnly() {
  const existing = await db
    .select()
    .from(users)
    .where(sql`email = 'demo@smartkitchen.ai'`)
    .limit(1);

  if (existing[0]) {
    const prefs = await db
      .select()
      .from(userPreferences)
      .where(sql`user_id = ${existing[0].id}`)
      .limit(1);

    if (!prefs[0]) {
      await db.insert(userPreferences).values({
        userId: existing[0].id,
        scoreWeights: DEFAULT_SCORE_WEIGHTS,
      });
    }

    return existing[0];
  }

  const [user] = await db
    .insert(users)
    .values({
      name: "Demo Chef",
      email: "demo@smartkitchen.ai",
    })
    .returning();

  await db.insert(userPreferences).values({
    userId: user.id,
    diet: "no_preference",
    cuisinePreferences: ["indian", "italian", "american"],
    cookingSkill: "beginner",
    maxCookingTime: 45,
    preferredMeal: "any",
    equipment: [
      "stove",
      "oven",
      "microwave",
      "blender",
      "pressure cooker",
    ],
    scoreWeights: DEFAULT_SCORE_WEIGHTS,
  });

  return user;
}
