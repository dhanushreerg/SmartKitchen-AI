#!/usr/bin/env tsx

/**
 * Generate images for recipes that are missing a real photo.
 *
 * Usage:
 *   npm run images:generate -- [--dry-run] [--limit N] [--concurrency 1|2] [--retry-failed]
 */

import { loadEnvConfig } from "@next/env";

interface Args {
  dryRun: boolean;
  retryFailed: boolean;
  limit: number | null;
  concurrency: 1 | 2;
}

function parseArgs(argv: string[]): Args {
  const args: Args = {
    dryRun: false,
    retryFailed: false,
    limit: null,
    concurrency: 1,
  };

  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];

    if (flag === "--dry-run") {
      args.dryRun = true;
    } else if (flag === "--retry-failed") {
      args.retryFailed = true;
    } else if (flag === "--limit") {
      const value = Number.parseInt(argv[++i] ?? "", 10);
      if (!Number.isFinite(value) || value < 1) {
        throw new Error("--limit requires a positive number");
      }
      args.limit = value;
    } else if (flag === "--concurrency") {
      const value = Number.parseInt(argv[++i] ?? "", 10);
      if (value !== 1 && value !== 2) {
        throw new Error("--concurrency must be 1 or 2");
      }
      args.concurrency = value;
    } else if (flag === "--help" || flag === "-h") {
      console.log(`Generate missing recipe images.

Options:
  --dry-run           List recipes that need images (no API calls)
  --retry-failed      Reset retryable failed jobs
  --limit <N>         Process at most N recipes
  --concurrency <1|2> Parallel lanes (default 1)`);
      process.exit(0);
    } else {
      throw new Error(`Unknown flag: ${flag} (see --help)`);
    }
  }

  return args;
}

async function main(): Promise<void> {
  // Load environment variables before initializing database/AI modules.
  loadEnvConfig(process.cwd());

  // Dynamic imports inside main avoid CommonJS top-level await errors.
  const { db } = await import("@/db");
  const { recipes } = await import("@/db/schema");

  const {
    isImageGenerationConfigured,
    recipeImageModel,
  } = await import("@/lib/ai/recipe-image-generator");

  const {
    drizzleJobStore,
    isRetryable,
  } = await import("@/lib/recipes/image-jobs");

  const {
    processRecipeImageJobs,
  } = await import("@/lib/recipes/image-worker");

  const {
    generatedAssetMatchesRecipe,
    isGeneratedRecipeAsset,
    isExternalRecipeAsset,
    verifiedImageForRecipe,
  } = await import("@/lib/recipes/recipe-image-manifest");

  function needsImage(name: string, image: string | null): boolean {
    if (verifiedImageForRecipe(name)) return false;
    if (!image) return true;

    if (
      image.includes("placeholder") ||
      image.toLowerCase().endsWith(".svg")
    ) {
      return true;
    }

    if (isGeneratedRecipeAsset(image)) {
      return !generatedAssetMatchesRecipe(image, name);
    }

    if (isExternalRecipeAsset(image)) return false;

    return true;
  }

  const args = parseArgs(process.argv.slice(2));

  const rows = await db
    .select({
      id: recipes.id,
      name: recipes.name,
      image: recipes.image,
      isAiGenerated: recipes.isAiGenerated,
    })
    .from(recipes);

  let candidates = rows.filter((row) =>
    needsImage(row.name, row.image)
  );

  if (args.limit != null) {
    candidates = candidates.slice(0, args.limit);
  }

  console.log(
    `Recipes: ${rows.length} total, ${candidates.length} missing a real image.`
  );

  if (args.dryRun) {
    for (const row of candidates) {
      console.log(
        `  - #${row.id} ${row.name} (current: ${row.image ?? "none"})`
      );
    }
    return;
  }

  if (candidates.length === 0) {
    console.log("Nothing to do — every recipe already has a verified or generated image.");
    return;
  }

  if (!isImageGenerationConfigured()) {
    throw new Error(
      "OPENAI_API_KEY is not set. Add it to .env.local and run the command again. Nothing was changed."
    );
  }

  if (args.retryFailed) {
    const failed = await drizzleJobStore.listJobs("failed");
    let reset = 0;

    for (const job of failed) {
      if (!isRetryable(job)) continue;

      await drizzleJobStore.resetToPending(job.recipeId);
      reset++;
    }

    console.log(`Reset ${reset} retryable failed job(s) to pending.`);
  }

  console.log(
    `Model: ${recipeImageModel()} · concurrency: ${args.concurrency}`
  );

  for (const row of candidates) {
    await drizzleJobStore.ensureJob(row.id, recipeImageModel());
  }

  const lanes: Array<typeof candidates> = Array.from(
    { length: args.concurrency },
    () => []
  );

  candidates.forEach((row, index) => {
    lanes[index % args.concurrency].push(row);
  });

  let completed = 0;
  let skipped = 0;
  let failed = 0;

  async function runLane(lane: typeof candidates): Promise<void> {
    for (const row of lane) {
      const result = await processRecipeImageJobs({
        limit: 1,
        recipeIds: [row.id],
      });

      if (result.completed > 0) {
        completed++;
        console.log(`[ok]   #${row.id} ${row.name}`);
      } else if (result.skippedExisting > 0) {
        skipped++;
        console.log(`[skip] #${row.id} ${row.name}`);
      } else {
        failed++;

        const message =
          result.errors[0]?.error ?? "unknown error";

        console.log(`[fail] #${row.id} ${row.name}: ${message}`);
      }
    }
  }

  await Promise.all(lanes.map(runLane));

  console.log(
    `\nDone: ${completed} generated, ${skipped} skipped, ${failed} failed.`
  );

  if (failed > 0) {
    console.log(
      "Retry after fixing the cause with: npm run images:generate -- --retry-failed"
    );
    process.exitCode = 1;
  }
}

main()
  .catch((error: unknown) => {
    console.error(
      error instanceof Error ? error.message : error
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      const dbModule = await import("@/db");
      await dbModule.pool?.end();
    } catch {
      // Database may not have initialized successfully.
    }
  });
