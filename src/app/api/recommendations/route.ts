import { matchRecipesForUser } from "@/lib/recipes/service";
import { daysUntil } from "@/lib/utils";
import { getUserContext } from "@/lib/user";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const ctx = await getUserContext();
    const ranked = await matchRecipesForUser({ sort: "smart" });

    const expiring = ctx.pantry
      .map((p) => ({
        ...p,
        days: daysUntil(p.expiryDate),
      }))
      .filter((p) => p.days != null && p.days <= 3)
      .sort((a, b) => (a.days ?? 99) - (b.days ?? 99));

    const wasteBoosted = await matchRecipesForUser({ sort: "waste" });

    const cookedThisWeek = ctx.history.filter((h) => {
      if (h.action !== "cooked") return false;
      const age = Date.now() - new Date(h.createdAt).getTime();
      return age < 7 * 24 * 60 * 60 * 1000;
    }).length;

    const analytics = {
      pantryCount: ctx.pantry.length,
      recipesPossible: ranked.filter((r) => r.match.ingredientCoverage >= 0.5).length,
      readyToCook: ranked.filter((r) => r.match.category === "ready").length,
      almostReady: ranked.filter((r) => r.match.category === "almost").length,
      ingredientsNearExpiry: expiring.length,
      cookedThisWeek,
      wasteReductionTip:
        expiring.length > 0
          ? `Use soon: ${expiring.map((e) => e.name).join(", ")}`
          : "No ingredients expiring in the next 3 days.",
    };

    return NextResponse.json({
      recommended: ranked.slice(0, 8),
      useBeforeExpiry: wasteBoosted
        .filter((r) => r.match.explanationData.usesExpiring.length > 0)
        .slice(0, 6),
      expiringIngredients: expiring,
      analytics,
    });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Failed to load recommendations" }, { status: 500 });
  }
}
