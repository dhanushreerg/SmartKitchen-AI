import { checkImageAdminAuth } from "@/lib/admin-auth";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Disabled: paid image generation has been removed. Retries are no longer
 * applicable because no generation jobs are created.
 */
export async function POST() {
  return NextResponse.json({
    ok: true,
    providerConfigured: false,
    message: "Image generation is disabled. Use local images in public/images/recipes/.",
    reset: 0,
  });
}
