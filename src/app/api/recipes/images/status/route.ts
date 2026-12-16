import { db } from "@/db";
import { recipeImageJobs, recipes } from "@/db/schema";
import { isImageGenerationConfigured } from "@/lib/ai/recipe-image-generator";
import { deriveImageStatus, drizzleJobStore } from "@/lib/recipes/image-jobs";
import { NOT_CONFIGURED_MESSAGE, processRecipeImageJobs } from "@/lib/recipes/image-worker";
import { resolveRecipeImage } from "@/lib/recipes/images";
import { RECIPE_IMAGE_PLACEHOLDER } from "@/lib/recipes/recipe-image-manifest";
import { eq, inArray } from "drizzle-orm";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
// A single-recipe poll may run one image generation, which can take a while.
export const maxDuration = 300;

/**
 * Read-only polling endpoint for recipe image generation.
 *
 * `?recipeId=12` for one recipe, or `?recipeIds=1,2,3` for a batch (used by
 * cards/lists so a single request serves many recipes).
 *
 * Self-heals legacy rows: an AI-generated recipe showing the placeholder with
 * no job row gets a job created on first poll, so it can never stay stuck in an
 * undefined state.
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const single = searchParams.get("recipeId");
    const many = searchParams.get("recipeIds");

    const ids = [
      ...(single ? [Number(single)] : []),
      ...(many
        ? many
            .split(",")
            .map((v) => Number(v.trim()))
            .filter((v) => Number.isFinite(v) && v > 0)
        : []),
    ]
      .filter((v) => Number.isFinite(v) && v > 0)
      .slice(0, 40);

    if (ids.length === 0) {
      return NextResponse.json({ error: "recipeId or recipeIds is required" }, { status: 400 });
    }

    const rows: Array<{
      id: number;
      name: string;
      cuisine: string;
      image: string | null;
      isAiGenerated: boolean;
    }> = await db
      .select({
        id: recipes.id,
        name: recipes.name,
        cuisine: recipes.cuisine,
        image: recipes.image,
        isAiGenerated: recipes.isAiGenerated,
      })
      .from(recipes)
      .where(inArray(recipes.id, ids));

    const jobs = await db
      .select()
      .from(recipeImageJobs)
      .where(inArray(recipeImageJobs.recipeId, ids));
    const jobById = new Map(jobs.map((j) => [j.recipeId, j]));

    // Serverless has no background worker, so a status poll also drives the
    // queue forward: at most one bounded job per request, only when a provider
    // key exists, and only for jobs that are genuinely due. Claiming is atomic,
    // so concurrent polls cannot double-generate.
    const providerReady = isImageGenerationConfigured();
    // Only a single-recipe poll (recipe detail / generation screen) may drive the
    // queue. Batch card polling reports status only, so one request can never
    // fan out into many paid provider calls. The shared client poller always sends
    // `recipeIds=`, so a request for exactly ONE id counts as a single-recipe poll;
    // otherwise queued jobs would never start until a cron run.
    const driveQueue = providerReady && (Boolean(single) || ids.length === 1);

    const results = [];
    for (const row of rows) {
      let job = jobById.get(row.id) ?? null;

      // Lazy self-heal for orphaned AI recipes (created before jobs existed).
      if (!job && row.isAiGenerated && (!row.image || row.image.includes("placeholder"))) {
        job = providerReady
          ? await drizzleJobStore.ensureJob(row.id).catch(() => null)
          : null;
        if (!providerReady && job === null) {
          // No provider: record the actionable terminal reason for the UI.
          await drizzleJobStore
            .ensureJob(row.id)
            .then(() => drizzleJobStore.markFailed(row.id, NOT_CONFIGURED_MESSAGE, undefined, true))
            .catch(() => null);
          job = await drizzleJobStore.getJob(row.id).catch(() => null);
        }
      }

      if (driveQueue && job && (job.status === "pending" || job.status === "failed")) {
        const processed = await processRecipeImageJobs({ limit: 1, recipeIds: [row.id] }).catch(() => null);
        if (processed) {
          job = (await drizzleJobStore.getJob(row.id).catch(() => null)) ?? job;
          // Re-read the row so the freshly persisted image URL is returned.
          const [fresh] = await db
            .select({ image: recipes.image })
            .from(recipes)
            .where(eq(recipes.id, row.id))
            .limit(1);
          if (fresh?.image) row.image = fresh.image;
        }
      }

      const status = deriveImageStatus(row.image, job);
      results.push({
        recipeId: row.id,
        name: row.name,
        status,
        imageUrl: row.image && !row.image.includes("placeholder") ? row.image : null,
        resolvedSrc: resolveRecipeImage({
          id: row.id,
          name: row.name,
          cuisine: row.cuisine,
          image: row.image,
        }),
        isPlaceholder: !row.image || row.image === RECIPE_IMAGE_PLACEHOLDER || row.image.includes("placeholder"),
        attempts: job?.attempts ?? 0,
        maxAttempts: job?.maxAttempts ?? 3,
        lastError: job?.lastError ?? null,
        canRetry: status === "failed" && (job ? job.attempts < job.maxAttempts : true),
      });
    }

    return NextResponse.json({ ok: true, images: results });
  } catch (error) {
    console.error("GET /api/recipes/images/status failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: "Image status unavailable" }, { status: 500 });
  }
}
