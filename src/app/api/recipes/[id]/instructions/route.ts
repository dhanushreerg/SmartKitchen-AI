import { upgradeRecipeInstructions } from "@/lib/recipes/detailed-upgrade";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * Upgrade ONE saved recipe to the very specific step-by-step method.
 * Safe to call repeatedly: already-detailed recipes are left alone, the original
 * steps are preserved in an audit row, and a method that fails validation is
 * never written.
 */
export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const recipeId = Number(id);
    if (!Number.isInteger(recipeId) || recipeId <= 0) {
      return NextResponse.json({ ok: false, error: "Invalid recipe id" }, { status: 400 });
    }
    const result = await upgradeRecipeInstructions(recipeId , { force: true });
    const status = result.status === "not_found" ? 404 : 200;
    return NextResponse.json({ ok: result.status === "upgraded" || result.status === "already_detailed", ...result }, { status });
  } catch (error) {
    console.error("POST /api/recipes/[id]/instructions failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: "Could not upgrade instructions" }, { status: 500 });
  }
}
