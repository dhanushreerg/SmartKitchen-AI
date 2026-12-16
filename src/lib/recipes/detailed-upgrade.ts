import { db } from "@/db";
import { aiRecipes, recipeIngredients, recipeInstructions, recipes } from "@/db/schema";
import { isAiConfigured } from "@/lib/ai/config";
import {
  generateDetailedInstructions,
  hasDetailedInstructions,
  type DetailedInstructionInput,
} from "@/lib/recipes/detailed-instructions";
import { ensureDemoUser } from "@/lib/user";
import { asc, eq } from "drizzle-orm";

export type UpgradeStatus =
  | "upgraded"
  | "already_detailed"
  | "not_configured"
  | "rejected"
  | "not_found";

export interface UpgradeResult {
  status: UpgradeStatus;
  recipeId: number;
  stepCount?: number;
  message: string;
}

/** One upgrade per recipe at a time — duplicate clicks/tabs share the same work. */
const inFlight = new Map<number, Promise<UpgradeResult>>();

export function upgradeRecipeInstructions(recipeId: number, options?: { force?: boolean }): Promise<UpgradeResult> {
  const running = inFlight.get(recipeId);
  if (running) return running;
  const work = doUpgrade(recipeId, options).finally(() => inFlight.delete(recipeId));
  inFlight.set(recipeId, work);
  return work;
}

async function doUpgrade(recipeId: number, options?: { force?: boolean }): Promise<UpgradeResult> {
  const [recipe] = await db.select().from(recipes).where(eq(recipes.id, recipeId)).limit(1);
  if (!recipe) return { status: "not_found", recipeId, message: "Recipe not found." };

  const [ingredients, instructions] = await Promise.all([
    db.select().from(recipeIngredients).where(eq(recipeIngredients.recipeId, recipeId)),
    db.select().from(recipeInstructions).where(eq(recipeInstructions.recipeId, recipeId)).orderBy(asc(recipeInstructions.stepNumber)),
  ]);
  const existing = instructions.map((i) => i.instruction);

  
  if (!isAiConfigured()) {
    return {
      status: "not_configured",
      recipeId,
      message: "Detailed instructions need the AI provider (set OPENAI_API_KEY). Your existing steps are unchanged.",
    };
  }

  const input: DetailedInstructionInput = {
    name: recipe.name,
    description: recipe.description,
    cuisine: recipe.cuisine,
    region: recipe.region,
    mealType: recipe.mealType,
    difficulty: recipe.difficulty,
    preparationTime: recipe.preparationTime,
    cookingTime: recipe.cookingTime,
    existingInstructions: existing,
    totalTime: recipe.totalTime,
    servings: recipe.servings,
    equipment: recipe.equipment ?? [],
    dietaryTags: (recipe.dietaryTags ?? []).filter((t) => t !== "ai-generated"),
    allergens: recipe.allergens ?? [],
    ingredients: ingredients.map((i) => ({
      name: i.name,
      canonicalName: i.canonicalName,
      quantity: i.quantity,
      unit: i.unit,
      optional: i.optional,
    })),
  };

  const generated = await generateDetailedInstructions(input);
  if (!generated) {
    return {
      status: "rejected",
      recipeId,
      message: "The AI's method did not pass the recipe-integrity checks, so your existing steps were kept.",
    };
  }

  const user = await ensureDemoUser();
  await db.transaction(async (tx) => {
    // Audit row first: the original steps are preserved verbatim.
    await tx.insert(aiRecipes).values({
      userId: user.id,
      recipeId,
      prompt: "detailed-instructions-upgrade",
      generatedData: {
        kind: "detailed_instructions_upgrade",
        recipeId,
        recipeName: recipe.name,
        previousSteps: existing,
        newStepCount: generated.steps.length,
        attempts: generated.attempts,
        warnings: generated.warnings,
        at: new Date().toISOString(),
      },
    });
    await tx.delete(recipeInstructions).where(eq(recipeInstructions.recipeId, recipeId));
    await tx.insert(recipeInstructions).values(
      generated.steps.map((instruction, idx) => ({ recipeId, stepNumber: idx + 1, instruction })),
    );
  });

  return {
    status: "upgraded",
    recipeId,
    stepCount: generated.steps.length,
    message: `Rewrote ${existing.length} step(s) as ${generated.steps.length} detailed steps.`,
  };
}
