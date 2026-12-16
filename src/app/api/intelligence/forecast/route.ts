import { generateLiveIntelligenceReport } from "@/lib/intelligence/server";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

const schema = z.object({
  windowDays: z.union([z.literal(7), z.literal(14), z.literal(30)]).default(7),
});

export async function POST(request: Request) {
  try {
    const body = schema.parse(await request.json().catch(() => ({})));
    const { report } = await generateLiveIntelligenceReport({ windowDays: body.windowDays });
    return NextResponse.json({
      windowDays: report.windowDays,
      forecast: report.forecast,
      metrics: report.metrics,
      items: report.allItems,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.flatten() }, { status: 400 });
    }
    return NextResponse.json({ error: "Failed to build forecast" }, { status: 500 });
  }
}
