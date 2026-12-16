#!/usr/bin/env tsx
/**
 * Worker runner: process due AI recipe-image jobs once and exit.
 *
 * Usage:
 *   npm run images:worker -- [--limit N]
 *
 * Safe for schedulers (cron, systemd timers, Vercel Cron via the HTTP endpoint):
 * job claiming is atomic, curated recipes never spend an API call, and repeated
 * runs never regenerate a completed image.
 */
import "dotenv/config";
import { processRecipeImageJobs } from "@/lib/recipes/image-worker";

function parseLimit(argv: string[]): number {
  const flag = argv.indexOf("--limit");
  if (flag === -1) return 2;
  const value = Number.parseInt(argv[flag + 1] ?? "", 10);
  if (!Number.isFinite(value) || value < 1 || value > 25) {
    throw new Error("--limit must be a number between 1 and 25");
  }
  return value;
}

async function main(): Promise<void> {
  const result = await processRecipeImageJobs({ limit: parseLimit(process.argv.slice(2)) });
  console.log(
    `Image worker: provider=${result.providerConfigured ? "configured" : "NOT configured (set OPENAI_API_KEY)"} ` +
      `storage=${result.storage} model=${result.model} reclaimed=${result.reclaimed} claimed=${result.claimed} ` +
      `completed=${result.completed} skipped=${result.skippedExisting} failed=${result.failed}`,
  );
  for (const error of result.errors) {
    console.log(`  [fail] recipe #${error.recipeId}: ${error.error}`);
  }
  if (result.failed > 0) process.exitCode = 1;
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    const dbModule = (await import("@/db")) as { pool?: { end: () => Promise<void> } };
    await dbModule.pool?.end().catch(() => undefined);
  });
