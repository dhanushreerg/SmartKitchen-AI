import { generateLiveIntelligenceReport } from "@/lib/intelligence/server";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

const schema = z.object({
  scenarioAId: z.string().optional(),
  scenarioBId: z.string().optional(),
  windowDays: z.union([z.literal(7), z.literal(14), z.literal(30)]).optional(),
  weights: z
    .object({
      spoilageRiskReduction: z.number().min(0).max(1).optional(),
      inventoryUtilization: z.number().min(0).max(1).optional(),
      nutritionSuitability: z.number().min(0).max(1).optional(),
      purchaseAvoidance: z.number().min(0).max(1).optional(),
      mealPlanCompatibility: z.number().min(0).max(1).optional(),
      cookingEffort: z.number().min(0).max(1).optional(),
      budgetImpact: z.number().min(0).max(1).optional(),
    })
    .optional(),
});

export async function POST(request: Request) {
  try {
    const body = schema.parse(await request.json().catch(() => ({})));
    const { report } = await generateLiveIntelligenceReport({
      windowDays: body.windowDays ?? 7,
      weights: body.weights,
    });

    const scenarioA =
      (body.scenarioAId && report.scenarios.find((s) => s.id === body.scenarioAId)) ||
      report.scenarios[0] ||
      null;
    const scenarioB =
      (body.scenarioBId && report.scenarios.find((s) => s.id === body.scenarioBId)) ||
      report.scenarios.find((s) => s.id !== scenarioA?.id && s.actionType === "buy_item") ||
      report.scenarios[1] ||
      null;

    const comparison =
      scenarioA && scenarioB
        ? {
            winnerId: scenarioA.score >= scenarioB.score ? scenarioA.id : scenarioB.id,
            scoreGap: Math.round(Math.abs(scenarioA.score - scenarioB.score) * 10) / 10,
            wasteRiskDifference: scenarioA.wasteRiskAfter - scenarioB.wasteRiskAfter,
            financialDifferenceInr: scenarioA.potentialSavingsInr - scenarioB.potentialSavingsInr,
            summary:
              scenarioA.score >= scenarioB.score
                ? `"${scenarioA.title}" outperforms "${scenarioB.title}" by ${Math.round((scenarioA.score - scenarioB.score) * 10) / 10} decision points.`
                : `"${scenarioB.title}" outperforms "${scenarioA.title}" by ${Math.round((scenarioB.score - scenarioA.score) * 10) / 10} decision points.`,
          }
        : null;

    return NextResponse.json({
      scenarioA,
      scenarioB,
      comparison,
      availableScenarios: report.scenarios,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.flatten() }, { status: 400 });
    }
    return NextResponse.json({ error: "Counterfactual simulation failed" }, { status: 500 });
  }
}
