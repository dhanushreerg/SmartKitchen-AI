import { db } from "@/db";
import { mealPlanItems, mealPlans } from "@/db/schema";
import { ensureDemoUser } from "@/lib/user";
import { desc, eq, inArray } from "drizzle-orm";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await ensureDemoUser();
    const plans = await db
      .select()
      .from(mealPlans)
      .where(eq(mealPlans.userId, user.id))
      .orderBy(desc(mealPlans.createdAt))
      .limit(5);

    if (plans.length === 0) {
      return NextResponse.json({ plans: [], activePlan: null });
    }

    const items = await db
      .select()
      .from(mealPlanItems)
      .where(inArray(mealPlanItems.mealPlanId, plans.map((p) => p.id)));

    const enriched = plans.map((plan) => ({
      ...plan,
      items: items
        .filter((i) => i.mealPlanId === plan.id)
        .sort((a, b) => a.dayIndex - b.dayIndex),
    }));

    return NextResponse.json({
      plans: enriched,
      activePlan: enriched.find((p) => p.status === "active") ?? enriched[0],
    });
  } catch (error) {
    console.error("GET /api/meal-plans failed", error);
    return NextResponse.json({ error: "Failed to load meal plans" }, { status: 500 });
  }
}
