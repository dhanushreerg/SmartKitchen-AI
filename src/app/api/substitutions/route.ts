import { getRecipeById } from "@/lib/recipes/service";
import {
  answerSubstitutionQuestion,
  findSubstitutions,
} from "@/lib/substitutions/engine";
import { getUserContext } from "@/lib/user";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

const schema = z.object({
  missingIngredient: z.string().min(1),
  recipeId: z.number().optional(),
  recipeName: z.string().optional(),
  question: z.string().optional(),
  requiredQuantity: z.number().optional(),
  requiredUnit: z.string().optional(),
});

export async function POST(request: Request) {
  try {
    const body = schema.parse(await request.json());
    const ctx = await getUserContext();

    let recipeName = body.recipeName;
    let recipeCuisine: string | undefined;
    let recipeDescription: string | undefined;
    let mealType: string | undefined;
    let requiredQuantity = body.requiredQuantity;
    let requiredUnit = body.requiredUnit;

    if (body.recipeId) {
      const recipe = await getRecipeById(body.recipeId);
      if (recipe) {
        recipeName = recipe.name;
        recipeCuisine = recipe.cuisine;
        recipeDescription = recipe.description;
        mealType = recipe.mealType;
        const ing = recipe.ingredients.find(
          (i) =>
            i.canonicalName === body.missingIngredient.toLowerCase() ||
            i.name.toLowerCase() === body.missingIngredient.toLowerCase(),
        );
        if (ing) {
          requiredQuantity = requiredQuantity ?? ing.quantity;
          requiredUnit = requiredUnit ?? ing.unit;
        }
      }
    }

    const query = {
      missingIngredient: body.missingIngredient,
      recipeName,
      recipeCuisine,
      recipeDescription,
      mealType,
      requiredQuantity,
      requiredUnit,
      pantryCanonicalNames: ctx.pantry.map((p) => p.canonicalName),
    };

    if (body.question) {
      const answered = answerSubstitutionQuestion(body.question, query);
      return NextResponse.json(answered);
    }

    const suggestions = findSubstitutions(query);
    return NextResponse.json({
      suggestions,
      answer:
        suggestions.length > 0
          ? `Top substitute for ${body.missingIngredient}: ${suggestions[0].substitute} (${Math.round(suggestions[0].confidence * 100)}% confidence).`
          : `No strong substitutes found for ${body.missingIngredient}.`,
    });
  } catch (error) {
    console.error(error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.flatten() }, { status: 400 });
    }
    return NextResponse.json({ error: "Substitution lookup failed" }, { status: 500 });
  }
}
