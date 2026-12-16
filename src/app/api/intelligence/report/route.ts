import { db } from "@/db";
import { kitchenIntelligenceReports } from "@/db/schema";
import { generateLiveIntelligenceReport } from "@/lib/intelligence/server";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const rawWindow = Number(searchParams.get("window") ?? 7);
    const windowDays = [7, 14, 30].includes(rawWindow) ? rawWindow : 7;

    const { userId, report } = await generateLiveIntelligenceReport({ windowDays });

    if (searchParams.get("saveSnapshot") === "true") {
      await db.insert(kitchenIntelligenceReports).values({
        userId,
        windowDays,
        reportData: report,
      });
    }

    return NextResponse.json({ report });
  } catch (error) {
    console.error("GET /api/intelligence/report failed", error);
    return NextResponse.json({ error: "Failed to compute kitchen intelligence report" }, { status: 500 });
  }
}
