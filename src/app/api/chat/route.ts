import { chatWithKitchenAssistant } from "@/lib/ai/llm";
import { matchRecipesForUser } from "@/lib/recipes/service";
import { runRecipeSearch } from "@/lib/search/retrieval";
import { getUserContext } from "@/lib/user";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

const schema = z.object({
  message: z.string().min(1),
  recipeId: z.number().optional(),
  mode: z.enum(["chat", "search"]).optional(),
});

export async function POST(request: Request) {
  try {
    const body = schema.parse(await request.json());
    const ctx = await getUserContext();
    const mode = body.mode ?? "chat";

    if (mode === "search") {
      const outcome = await runRecipeSearch(body.message);
      return NextResponse.json({
        // Structured query representation (intent + extracted constraints).
        parsed: outcome.parsed,
        intent: outcome.parsed.intent,
        heading: outcome.heading,
        reply: outcome.reply,
        relaxedConstraints: outcome.relaxedConstraints,
        recipes: outcome.recipes,
        variations: outcome.variations,
        generated: outcome.generated,
        generationAvailable: outcome.generationAvailable,
        noResults: outcome.noResults,
        error: outcome.error,
        counts: outcome.counts,
      });
    }

    const ranked = await matchRecipesForUser({ sort: "smart" });
    const reply = await chatWithKitchenAssistant({
      message: body.message,
      pantry: ctx.pantry.map((p) => ({
        name: p.name,
        quantity: p.quantity,
        unit: p.unit,
      })),
      topRecipes: ranked.slice(0, 8).map((r) => ({
        name: r.name,
        score: r.match.score,
        totalTime: r.totalTime,
        missing: r.match.missingIngredients.length,
      })),
      currentRecipe: body.recipeId
        ? {
            name: ranked.find((r) => r.id === body.recipeId)?.name ?? "selected recipe",
            missing: ranked
              .find((r) => r.id === body.recipeId)
              ?.match.missingIngredients.map((m) => m.name),
          }
        : null,
    });

    return NextResponse.json({
      reply,
      recipes: ranked.slice(0, 5),
    });
  } catch (error) {
    console.error(error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.flatten() }, { status: 400 });
    }
    return NextResponse.json({ error: "Chat failed" }, { status: 500 });
  }
}
