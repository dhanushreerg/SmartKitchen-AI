import { db } from "@/db";
import {
  aiRecipes,
  recipeIngredients,
  recipeInstructions,
  recipes,
} from "@/db/schema";
import { generateRecipeFromPantry } from "@/lib/ai/llm";
import {
  isImageGenerationConfigured,
  recipeImageModel,
} from "@/lib/ai/recipe-image-generator";
import { NOT_CONFIGURED_MESSAGE } from "@/lib/recipes/image-worker";
import { drizzleJobStore } from "@/lib/recipes/image-jobs";
import { withDetailedInstructions } from "@/lib/recipes/detailed-instructions";
import { ensureDemoUser, getUserContext } from "@/lib/user";
import { normalizeProfile } from "@/lib/diet/rules";
import { NextResponse } from "next/server";
import { RECIPE_IMAGE_PLACEHOLDER } from "@/lib/recipes/recipe-image-manifest";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const user = await ensureDemoUser();
    const ctx = await getUserContext();
    const body = await request.json().catch(() => ({}));
    const save = Boolean((body as { save?: boolean }).save ?? true);

    if (ctx.pantry.length === 0) {
      return NextResponse.json(
        { error: "Add ingredients to your pantry first." },
        { status: 400 },
      );
    }

    const dietProfile = normalizeProfile(ctx.preferences?.dietPreferences ?? null);

    const { recipe: baseRecipe, validation } = await generateRecipeFromPantry(
      ctx.pantry.map((p) => ({
        name: p.name,
        canonicalName: p.canonicalName,
        quantity: p.quantity,
        unit: p.unit,
      })),
      {
        diet: ctx.preferences?.diet,
        maxTime: ctx.preferences?.maxCookingTime,
        mealType: ctx.preferences?.preferredMeal,
        dietProfile,
        allergies: ctx.preferences?.allergies ?? [],
        dislikedIngredients: ctx.preferences?.dislikedIngredients ?? [],
      },
    );

    // Very specific, validated step-by-step method (falls back to the original steps).
    const generated = validation.passed ? await withDetailedInstructions(baseRecipe) : baseRecipe;

    const nutrition = validation.nutrition;

    let recipeId: number | null = null;
    let imageStatus: "pending" | "processing" | "completed" | "failed" = "failed";
    let imageJobId: number | null = null;

    if (save && validation.passed) {
      const [created] = await db
        .insert(recipes)
        .values({
          name: generated.name,
          description: generated.description,
          cuisine: generated.cuisine,
          mealType: generated.mealType,
          difficulty: generated.difficulty,
          preparationTime: generated.preparationTime,
          cookingTime: generated.cookingTime,
          totalTime: generated.totalTime,
          servings: generated.servings,
          dietaryTags: [...generated.dietaryTags, "ai-generated"],
          allergens: [],
          equipment: generated.equipment,
          image: RECIPE_IMAGE_PLACEHOLDER,
          nutrition: {
            calories: nutrition.calories,
            protein: nutrition.protein,
            carbs: nutrition.carbs,
            fat: nutrition.fat,
            fiber: nutrition.fiber,
            sugar: nutrition.sugar,
          },
          spiceLevel: 1,
          isAiGenerated: true,
          popularity: 10,
        })
        .returning();

      recipeId = created.id;

      for (const ing of generated.ingredients) {
        await db.insert(recipeIngredients).values({
          recipeId: created.id,
          name: ing.name,
          canonicalName: ing.canonicalName,
          quantity: ing.quantity,
          unit: ing.unit,
          optional: ing.optional,
        });
      }

      for (let i = 0; i < generated.instructions.length; i++) {
        await db.insert(recipeInstructions).values({
          recipeId: created.id,
          stepNumber: i + 1,
          instruction: generated.instructions[i],
        });
      }

      await db.insert(aiRecipes).values({
        userId: user.id,
        recipeId: created.id,
        prompt: "Generate from pantry",
        generatedData: generated,
      });

      // Durable image-generation job. The recipe is already saved — the user is
      // never blocked on image generation. Unique recipe_id prevents duplicates.
      const job = await drizzleJobStore
        .ensureJob(created.id, recipeImageModel())
        .catch((error) => {
          console.error("Could not create image job:", error instanceof Error ? error.message : error);
          return null;
        });

      if (job) {
        if (isImageGenerationConfigured()) {
          // Provider available: leave the job pending. The status endpoint and
          // the scheduled worker both drain the queue, so it cannot sit forever.
          imageStatus = job.status === "completed" ? "completed" : "pending";
        } else {
          // No provider: record a terminal, actionable failure immediately so the
          // UI shows a retry instead of an endless "Plating your photo…" state.
          const failedJob = await drizzleJobStore
            .markFailed(created.id, NOT_CONFIGURED_MESSAGE, recipeImageModel(), true)
            .catch(() => null);
          imageStatus = failedJob?.status ?? "failed";
        }
      } else {
        imageStatus = "failed";
      }
      imageJobId = job?.id ?? null;
    }

    return NextResponse.json({
      recipe: generated,
      recipeId,
      image: RECIPE_IMAGE_PLACEHOLDER,
      imageStatus,
      imageJobId,
      label: "✨ AI Generated Recipe",
      validation: {
        passed: validation.passed,
        violations: validation.violations,
        dietConstraints: validation.dietConstraints,
      },
      nutrition,
      saved: Boolean(recipeId),
    });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Generation failed" }, { status: 500 });
  }
}
