import { db } from "@/db";
import { recipes } from "@/db/schema";
import { clearRecipeImageCache, RECIPE_IMAGE_PLACEHOLDER, verifiedImageForRecipe } from "@/lib/recipes/images";
import { eq } from "drizzle-orm";

export interface ImageSyncReport {
  checked: number;
  corrected: number;
  unresolved: number;
}

/**
 * Repairs recipe → image associations using only the verified local manifest.
 *
 * Deterministic pass (always): any row whose stored image is not the verified
 * asset for its recipe identity is corrected to that asset. This fixes legacy
 * rows that pointed at files which never existed, and stale/mismatched values,
 * without touching names, ingredients, nutrition or instructions.
 *
 * No network lookups are performed: if a recipe has no verified local asset,
 * its image is set to the neutral placeholder.
 */
export async function syncRecipeImages(): Promise<ImageSyncReport> {
  const report: ImageSyncReport = {
    checked: 0,
    corrected: 0,
    unresolved: 0,
  };

  const rows = await db
    .select({
      id: recipes.id,
      name: recipes.name,
      image: recipes.image,
    })
    .from(recipes);

  report.checked = rows.length;

  for (const row of rows) {
    const verified = verifiedImageForRecipe(row.name);

    if (verified) {
      if (row.image !== verified) {
        await db.update(recipes).set({ image: verified }).where(eq(recipes.id, row.id));
        report.corrected += 1;
      }
      continue;
    }

    // No verified local asset for this identity: set placeholder.
    if (row.image !== RECIPE_IMAGE_PLACEHOLDER) {
      await db.update(recipes).set({ image: RECIPE_IMAGE_PLACEHOLDER }).where(eq(recipes.id, row.id));
      report.corrected += 1;
    }
    report.unresolved += 1;
  }

  if (report.corrected > 0 || report.unresolved > 0) {
    // Never let a corrected row keep serving a cached wrong image.
    clearRecipeImageCache();
  }

  return report;
}
