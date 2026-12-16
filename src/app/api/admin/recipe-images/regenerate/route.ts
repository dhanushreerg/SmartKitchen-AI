import { checkImageAdminAuth } from "@/lib/admin-auth";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ recipeId: z.number().int().positive().optional() });

/**
 * Disabled: paid image generation has been removed. Regeneration is no longer
 * applicable because no image jobs are created.
 */
export async function POST(request: Request) {
  const auth = checkImageAdminAuth(request);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.message }, { status: auth.status });
  }

  try {
    const body = bodySchema.parse(await request.json().catch(() => ({})));
    return NextResponse.json({
      ok: true,
      providerConfigured: false,
      message: "Image generation is disabled. Use local images in public/images/recipes/.",
      claimed: 0,
      completed: 0,
      failed: 0,
      skippedExisting: 0,
      reclaimed: 0,
      errors: [],
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ ok: false, error: "Invalid request" }, { status: 400 });
    }
    console.error(error);
    return NextResponse.json({ ok: false, error: "Regeneration failed" }, { status: 500 });
  }
}
