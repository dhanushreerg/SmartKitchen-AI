import { db } from "@/db";
import { detectedIngredients, imageScans } from "@/db/schema";
import {
  ingredientDetectionService,
  VisionUnavailableError,
} from "@/lib/ai/vision";
import { ensureDemoUser } from "@/lib/user";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const schema = z.object({
  imageBase64: z.string().min(20),
  mimeType: z.string().default("image/jpeg"),
  fileName: z.string().max(255).optional(),
});

const ALLOWED_MIME = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);

export async function POST(request: Request) {
  let scanId: number | undefined;

  try {
    const user = await ensureDemoUser();
    const body = schema.parse(await request.json());
    const mimeType = body.mimeType.toLowerCase().split(";")[0].trim();

    if (!ALLOWED_MIME.has(mimeType)) {
      return NextResponse.json(
        { error: "Unsupported image type. Use JPEG, PNG, or WebP." },
        { status: 400 },
      );
    }

    const encoded = body.imageBase64.replace(/^data:[^,]+,/, "");
    if (!/^[A-Za-z0-9+/=\s]+$/.test(encoded)) {
      return NextResponse.json({ error: "The uploaded image data is invalid." }, { status: 400 });
    }
    const approxBytes = Math.floor((encoded.replace(/\s/g, "").length * 3) / 4);
    if (approxBytes < 256 || approxBytes > MAX_IMAGE_BYTES) {
      return NextResponse.json(
        { error: "Image must be valid and no larger than 8MB." },
        { status: 400 },
      );
    }

    const [scan] = await db
      .insert(imageScans)
      .values({
        userId: user.id,
        imageName: body.fileName ?? "fridge-scan",
        status: "processing",
      })
      .returning();
    scanId = scan.id;

    const result = await ingredientDetectionService.detectIngredients(body.imageBase64, mimeType);

    await db
      .update(imageScans)
      .set({
        status: "completed",
        rawResponse: {
          provider: result.provider,
          model: result.model,
          detections: result.detections,
        },
      })
      .where(eq(imageScans.id, scan.id));

    const saved: Array<{ id: number }> = [];
    for (const detection of result.detections) {
      const [row] = await db
        .insert(detectedIngredients)
        .values({
          scanId: scan.id,
          name: detection.name,
          canonicalName: detection.canonicalName,
          confidence: detection.confidence,
          estimatedQuantity: detection.estimatedQuantity,
          unit: detection.unit,
          confirmed: false,
        })
        .returning();
      if (row) saved.push(row);
    }

    return NextResponse.json({
      scanId: scan.id,
      provider: result.provider,
      model: result.model,
      detections: result.detections.map((detection, index) => ({
        ...detection,
        id: saved[index]?.id,
      })),
      message:
        result.detections.length === 0
          ? "No ingredients could be identified confidently. Try a clearer photo or add ingredients manually."
          : "Ingredients detected. Review and confirm them before adding to your pantry.",
    });
  } catch (error) {
    if (scanId !== undefined) {
      await db
        .update(imageScans)
        .set({
          status: "failed",
          rawResponse: { error: error instanceof Error ? error.message : "Unknown scan failure" },
        })
        .where(eq(imageScans.id, scanId))
        .catch((dbError) => console.error("Could not mark image scan failed", dbError));
    }

    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.flatten() }, { status: 400 });
    }
    if (error instanceof VisionUnavailableError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }

    console.error("Fridge image recognition failed", error);
    return NextResponse.json(
      { error: "Image recognition failed. No ingredients were added. Check your vision API configuration or try again later." },
      { status: 502 },
    );
  }
}
