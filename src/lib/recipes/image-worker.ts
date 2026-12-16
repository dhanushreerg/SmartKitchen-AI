
import { db } from "@/db";
import {
  recipeIngredients,
  recipeInstructions,
  recipes,
} from "@/db/schema";
import {
  RecipeImageError,
  generateRecipeImageBytes,
  isImageGenerationConfigured,
  recipeImageModel,
  type RecipeImagePromptInput,
} from "@/lib/ai/recipe-image-generator";
import {
  drizzleJobStore,
  type JobStore,
} from "@/lib/recipes/image-jobs";
import {
  normalizeToWebp,
  saveRecipeImage,
} from "@/lib/recipes/image-storage";
import { clearRecipeImageCache } from "@/lib/recipes/images";
import { verifiedImageForRecipe } from "@/lib/recipes/recipe-image-manifest";
import { eq } from "drizzle-orm";

export const NOT_CONFIGURED_MESSAGE =
  "Recipe photo generation is not configured. Add OPENAI_API_KEY to .env.local and retry. No placeholder or remote image will be substituted.";

export interface ProcessJobsOptions {
  limit?: number;
  recipeIds?: number[];
  force?: boolean;
  store?: JobStore;
  loadRecipe?: (
    recipeId: number,
  ) => Promise<
    (RecipeImagePromptInput & { storedImage: string | null }) | null
  >;
  generate?: typeof generateRecipeImageBytes;
  save?: typeof saveRecipeImage;
}

export interface ProcessJobsResult {
  providerConfigured: boolean;
  model: string;
  storage: string;
  reclaimed: number;
  claimed: number;
  completed: number;
  failed: number;
  skippedExisting: number;
  errors: Array<{ recipeId: number; error: string }>;
}

async function defaultLoadRecipe(
  recipeId: number,
): Promise<
  (RecipeImagePromptInput & { storedImage: string | null }) | null
> {
  const [recipe] = await db
    .select()
    .from(recipes)
    .where(eq(recipes.id, recipeId))
    .limit(1);

  if (!recipe) return null;

  const [ingredients, instructions] = await Promise.all([
    db
      .select()
      .from(recipeIngredients)
      .where(eq(recipeIngredients.recipeId, recipeId)),
    db
      .select()
      .from(recipeInstructions)
      .where(eq(recipeInstructions.recipeId, recipeId)),
  ]);

  return {
    name: recipe.name,
    description: recipe.description,
    cuisine: recipe.cuisine,
    region: recipe.region,
    mealType: recipe.mealType,
    ingredients: ingredients.map((i) => ({
      name: i.name,
      quantity: i.quantity,
      unit: i.unit,
    })),
    dietaryTags: recipe.dietaryTags ?? [],
    preparation: instructions
      .sort((a, b) => a.stepNumber - b.stepNumber)
      .slice(0, 3)
      .map((s) => s.instruction),
    storedImage: recipe.image,
  };
}

export async function processRecipeImageJobs(
  options?: ProcessJobsOptions,
): Promise<ProcessJobsResult> {
  const store = options?.store ?? drizzleJobStore;
  const loadRecipe = options?.loadRecipe ?? defaultLoadRecipe;
  const generate = options?.generate ?? generateRecipeImageBytes;
  const save = options?.save ?? saveRecipeImage;

  const model = isImageGenerationConfigured()
    ? recipeImageModel()
    : "not-configured";

  const limit = Math.max(
    1,
    Math.min(25, Math.floor(options?.limit ?? 2) || 2),
  );

  const result: ProcessJobsResult = {
    providerConfigured: isImageGenerationConfigured(),
    model,
    storage: process.env.BLOB_READ_WRITE_TOKEN ? "blob" : "local",
    reclaimed: 0,
    claimed: 0,
    completed: 0,
    failed: 0,
    skippedExisting: 0,
    errors: [],
  };

  result.reclaimed = await store.reclaimStale().catch((error) => {
    console.error(
      "Image job reclaim failed:",
      error instanceof Error ? error.message : error,
    );
    return 0;
  });

  // Do not silently substitute generic or remote images. Actual local photos
  // require a configured image-generation API key.
  if (!result.providerConfigured) {
    result.errors.push({ recipeId: 0, error: NOT_CONFIGURED_MESSAGE });
    result.failed = 1;
    return result;
  }

  // ORIGINAL AI IMAGE GENERATION PATH.
  const jobs = await store.claimDueJobs(limit, options?.recipeIds);
  result.claimed = jobs.length;

  for (const job of jobs) {
    try {
      const recipe = await loadRecipe(job.recipeId);

      if (!recipe) {
        await store.markFailed(
          job.recipeId,
          "Recipe no longer exists",
          model,
          true,
        );
        result.failed++;
        continue;
      }

      const verified = verifiedImageForRecipe(recipe.name);

      if (verified) {
        await store.completeWithImage(
          job.recipeId,
          verified,
          model,
        );
        clearRecipeImageCache();
        result.skippedExisting++;
        continue;
      }

      if (
        !options?.force &&
        isGeneratedAssetForRecipe(
          recipe.storedImage,
          recipe.name,
        )
      ) {
        await store.completeWithImage(
          job.recipeId,
          recipe.storedImage!,
          model,
        );
        result.skippedExisting++;
        continue;
      }

      const { data } = await generate({
        name: recipe.name,
        description: recipe.description,
        cuisine: recipe.cuisine,
        region: recipe.region,
        mealType: recipe.mealType,
        ingredients: recipe.ingredients,
        dietaryTags: recipe.dietaryTags,
        preparation: recipe.preparation,
      });

      const normalized = await normalizeToWebp(data);

      const saved = await save({
        recipeName: recipe.name,
        data: normalized.data,
        extension: normalized.extension,
        contentType: normalized.contentType,
      });

      await store.completeWithImage(
        job.recipeId,
        saved.url,
        model,
      );

      clearRecipeImageCache();
      result.completed++;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : String(error);

      const terminal =
        error instanceof RecipeImageError && !error.retryable;

      console.error(
        `Recipe image job failed for recipe ${job.recipeId}: ${message}`,
      );

      await store
        .markFailed(job.recipeId, message, model, terminal)
        .catch((dbError) =>
          console.error(
            "Failed to record image job failure:",
            dbError,
          ),
        );

      result.failed++;
      result.errors.push({
        recipeId: job.recipeId,
        error: message,
      });
    }
  }

  return result;
}

export function isGeneratedAssetForRecipe(
  image: string | null | undefined,
  recipeName: string,
): boolean {
  if (!image) return false;
  if (image.includes("placeholder")) return false;

  const slug = recipeName
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();

  if (!slug) return false;

  if (image.startsWith("/images/recipes/")) {
    return image.startsWith(`/images/recipes/${slug}.`);
  }

  if (image.startsWith("https://")) {
    const tail = image.split("/").pop() ?? "";
    return tail.startsWith(`${slug}.`);
  }

  return false;
}
