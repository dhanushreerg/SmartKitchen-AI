
import { db } from "@/db";
import { recipes } from "@/db/schema";
import { recipeImageModel } from "@/lib/ai/recipe-image-generator";
import { drizzleJobStore } from "@/lib/recipes/image-jobs";
import { processRecipeImageJobs } from "@/lib/recipes/image-worker";
import { verifiedImageForRecipe } from "@/lib/recipes/recipe-image-manifest";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { existsSync } from "node:fs";
import path from "node:path";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const schema = z.object({
  recipeId: z.number().int().positive(),
});

function isExistingLocalRecipeImage(image: string | null | undefined): boolean {
  if (!image || !image.startsWith("/images/recipes/")) {
    return false;
  }

  // Prevent paths from escaping the public directory.
  const filename = image.replace(/^\/images\//, "");
  const fullPath = path.join(process.cwd(), "public", "images", filename);

  return existsSync(fullPath);
}

export async function POST(request: Request) {
  try {
    const body = schema.parse(await request.json());

    const [recipe] = await db
      .select({
        id: recipes.id,
        name: recipes.name,
        image: recipes.image,
        isAiGenerated: recipes.isAiGenerated,
      })
      .from(recipes)
      .where(eq(recipes.id, body.recipeId))
      .limit(1);

    if (!recipe) {
      return NextResponse.json(
        { ok: false, error: `Recipe ${body.recipeId} not found` },
        { status: 404 },
      );
    }

    // First check the verified manifest.
    const curated = verifiedImageForRecipe(recipe.name);

    // Then check whether the database points to an existing local photo.
    const databaseImageExists = isExistingLocalRecipeImage(recipe.image);

    const existingLocalImage = curated || (databaseImageExists ? recipe.image : null);

    // A real local photo means there is nothing to generate.
    if (existingLocalImage) {
      await drizzleJobStore.ensureJob(recipe.id, recipeImageModel());

      await drizzleJobStore.completeWithImage(
        recipe.id,
        existingLocalImage,
        recipeImageModel(),
      );

      const job = await drizzleJobStore.getJob(recipe.id);

      return NextResponse.json({
        ok: true,
        recipeId: recipe.id,
        status: "completed",
        imageUrl: existingLocalImage,
        message: "Existing local recipe photo found. AI generation skipped.",
        job,
      });
    }

    // Only recipes without an existing local photo reach this point.
    const existing = await drizzleJobStore.getJob(recipe.id);

    if (existing?.status === "completed" && existing.imageUrl) {
      return NextResponse.json({
        ok: true,
        recipeId: recipe.id,
        status: "completed",
        imageUrl: existing.imageUrl,
        message: "Image already generated.",
      });
    }

    if (existing && existing.attempts >= existing.maxAttempts) {
      return NextResponse.json(
        {
          ok: false,
          error: `Maximum attempts (${existing.maxAttempts}) reached. ${
            existing.lastError ?? ""
          }`.trim(),
          status: "failed",
          attempts: existing.attempts,
        },
        { status: 429 },
      );
    }

    await drizzleJobStore.ensureJob(recipe.id, recipeImageModel());

    if (existing?.status === "failed") {
      await drizzleJobStore.resetToPending(recipe.id);
    }

    const result = await processRecipeImageJobs({
      limit: 1,
      recipeIds: [recipe.id],
    });

    const job = await drizzleJobStore.getJob(recipe.id);

    const [updatedRecipe] = await db
      .select({ image: recipes.image })
      .from(recipes)
      .where(eq(recipes.id, recipe.id));

    return NextResponse.json({
      ok: result.completed > 0 || result.skippedExisting > 0,
      recipeId: recipe.id,
      status: job?.status ?? "failed",
      imageUrl: job?.imageUrl ?? updatedRecipe?.image ?? null,
      attempts: job?.attempts ?? 0,
      maxAttempts: job?.maxAttempts ?? 3,
      lastError: job?.lastError ?? result.errors[0]?.error ?? null,
      providerConfigured: result.providerConfigured,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { ok: false, error: "Invalid request" },
        { status: 400 },
      );
    }

    console.error(
      "POST /api/recipes/images/retry failed:",
      error instanceof Error ? error.message : error,
    );

    return NextResponse.json(
      { ok: false, error: "Image retry failed" },
      { status: 500 },
    );
  }
}
