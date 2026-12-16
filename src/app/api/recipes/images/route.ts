import { db } from "@/db";
import { recipes } from "@/db/schema";
import { syncRecipeImages } from "@/lib/recipes/image-sync";
import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Counts only — never triggers network lookups. */
export async function GET() {
  try {
    const [rows] = await db
      .select({
        total: sql<number>`count(*)::int`,
        withLocalAsset: sql<number>`count(*) filter (where image like '/images/recipes/%' and image not like '%placeholder%')::int`,
        withProviderAsset: sql<number>`count(*) filter (where image like 'https://%')::int`,
        placeholder: sql<number>`count(*) filter (where image like '%placeholder-plate.svg')::int`,
        missing: sql<number>`count(*) filter (where image is null)::int`,
      })
      .from(recipes);

    return NextResponse.json({
      ok: true,
      verifiedManifestEntries: Object.keys(
        (await import("@/lib/recipes/recipe-image-manifest")).VERIFIED_RECIPE_IMAGES,
      ).length,
      ...rows,
    });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ ok: false, error: "Image status unavailable" }, { status: 500 });
  }
}

/** Repairs recipe → image associations using only the verified local manifest. */
export async function POST() {
  try {
    const report = await syncRecipeImages();
    return NextResponse.json({ ok: true, ...report });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ ok: false, error: "Image sync failed" }, { status: 500 });
  }
}
