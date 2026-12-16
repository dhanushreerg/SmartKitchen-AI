import { db } from "@/db";
import { recipes } from "@/db/schema";
import { checkImageAdminAuth } from "@/lib/admin-auth";
import { drizzleJobStore } from "@/lib/recipes/image-jobs";
import { RECIPE_IMAGE_PLACEHOLDER, assetMatchesRecipe } from "@/lib/recipes/recipe-image-manifest";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Protected overview of recipe image coverage and job status. */
export async function GET(request: Request) {
  const auth = checkImageAdminAuth(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.message }, { status: auth.status });
  }

  try {
    const [stats, rows, jobs] = await Promise.all([
      drizzleJobStore.stats(),
      db
        .select({ id: recipes.id, name: recipes.name, image: recipes.image, isAiGenerated: recipes.isAiGenerated })
        .from(recipes),
      drizzleJobStore.listJobs(),
    ]);

    const nameById = new Map(rows.map((row) => [row.id, row.name]));
    let withImage = 0;
    const remaining: Array<{ id: number; name: string }> = [];
    for (const row of rows) {
      const valid =
        Boolean(row.image) &&
        row.image !== RECIPE_IMAGE_PLACEHOLDER &&
        assetMatchesRecipe(row.image!, row.name);
      if (valid) withImage += 1;
      else remaining.push({ id: row.id, name: row.name });
    }

    return NextResponse.json({
      ok: true,
      providerConfigured: false,
      model: "none",
      storage: "local",
      stats,
      totals: { recipes: rows.length, withImage, remaining: remaining.length },
      jobs: jobs.map((job) => ({ ...job, recipeName: nameById.get(job.recipeId) ?? `#${job.recipeId}` })),
      remaining: remaining.slice(0, 200),
    });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ ok: false, error: "Image status unavailable" }, { status: 500 });
  }
}
