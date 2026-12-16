import { matchRecipesForUser } from "@/lib/recipes/service";
import type { SortMode } from "@/lib/matching/engine";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

const schema = z.object({
  sort: z
    .enum(["smart", "fastest", "fewest_missing", "pantry_use", "waste"])
    .optional(),
  minCoverage: z.number().min(0).max(1).optional(),
  cuisine: z.string().nullable().optional(),
  mealType: z.string().nullable().optional(),
  diet: z.string().nullable().optional(),
  maxTime: z.number().nullable().optional(),
  difficulty: z.string().nullable().optional(),
  searchIngredients: z.array(z.string()).optional(),
});

export async function POST(request: Request) {
  try {
    const body = schema.parse(await request.json().catch(() => ({})));
    const ranked = await matchRecipesForUser({
      sort: body.sort as SortMode | undefined,
      minCoverage: body.minCoverage,
      cuisine: body.cuisine,
      mealType: body.mealType,
      diet: body.diet,
      maxTime: body.maxTime,
      difficulty: body.difficulty,
      searchIngredients: body.searchIngredients,
    });

    const ready = ranked.filter((r) => r.match.category === "ready");
    const almost = ranked.filter((r) => r.match.category === "almost");
    const needsShopping = ranked.filter((r) => r.match.category === "needs_shopping");

    return NextResponse.json({
      recipes: ranked,
      summary: {
        total: ranked.length,
        ready: ready.length,
        almost: almost.length,
        needsShopping: needsShopping.length,
      },
    });
  } catch (error) {
    console.error(error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.flatten() }, { status: 400 });
    }
    return NextResponse.json({ error: "Matching failed" }, { status: 500 });
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const sort = (searchParams.get("sort") as SortMode) || "smart";
  const cuisine = searchParams.get("cuisine");
  const mealType = searchParams.get("mealType");
  const diet = searchParams.get("diet");
  const maxTime = searchParams.get("maxTime");
  const difficulty = searchParams.get("difficulty");
  const minCoverage = searchParams.get("minCoverage");

  try {
    const ranked = await matchRecipesForUser({
      sort,
      cuisine,
      mealType,
      diet,
      maxTime: maxTime ? Number(maxTime) : null,
      difficulty,
      minCoverage: minCoverage ? Number(minCoverage) : undefined,
    });

    return NextResponse.json({
      recipes: ranked,
      summary: {
        total: ranked.length,
        ready: ranked.filter((r) => r.match.category === "ready").length,
        almost: ranked.filter((r) => r.match.category === "almost").length,
        needsShopping: ranked.filter((r) => r.match.category === "needs_shopping").length,
      },
    });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Matching failed" }, { status: 500 });
  }
}
