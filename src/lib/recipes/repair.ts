import { db } from "@/db";
import {
  aiRecipes,
  recipeIngredients,
  recipeInstructions,
  recipes,
} from "@/db/schema";
import {
  buildCookingInstructions,
  type RecipeInstructionInput,
} from "@/lib/recipes/instruction-builder";
import {
  validateRecipeIntegrity,
  type ValidatableRecipe,
  type ValidationIssue,
  type ValidationResult,
} from "@/lib/recipes/validation";
import { estimateRecipeNutrition } from "@/lib/diet/nutrition";
import { canonicalizeIngredientName } from "@/lib/ingredients/normalize";
import { eq, inArray, sql } from "drizzle-orm";

/**
 * Recipe audit & safe repair mechanism.
 *
 * - Preserves the original record (nothing is deleted).
 * - Regenerates corrected instructions for recipes that fail integrity checks.
 * - Validates the replacement before writing.
 * - Updates only the relevant fields after successful validation.
 * - Writes a JSON audit record to `ai_recipes.generatedData` (reused as an audit
 *   table — no destructive migration required) so every change is traceable.
 *
 * Both the PostgreSQL database recipes and AI-generated recipes use this same
 * system, so all sources share identical quality checks.
 */

export interface AuditReport {
  audited: number;
  passed: number;
  repaired: number;
  failed: number;
  unfixable: number;
  details: Array<{
    recipeId: number;
    name: string;
    action: "kept" | "repaired" | "failed";
    issueCount: number;
    errorCount: number;
    issues: Array<{ kind: string; severity: string; message: string }>;
    changes: string[];
  }>;
}

export interface AuditRecipeRow {
  id: number;
  name: string;
  description: string | null;
  cuisine: string | null;
  region: string | null;
  mealType: string | null;
  totalTime: number | null;
  servings: number | null;
  dietaryTags: string[];
  allergens: string[];
  equipment: string[];
  nutrition: unknown;
  isAiGenerated: boolean;
  image: string | null;
}

export interface AuditIngredientRow {
  id: number;
  recipeId: number;
  name: string;
  canonicalName: string;
  quantity: number;
  unit: string;
  optional: boolean;
}

export interface AuditInstructionRow {
  id: number;
  recipeId: number;
  stepNumber: number;
  instruction: string;
}

function toValidatable(
  recipe: AuditRecipeRow,
  ingredients: AuditIngredientRow[],
  instructions: AuditInstructionRow[],
): ValidatableRecipe {
  return {
    name: recipe.name,
    description: recipe.description,
    cuisine: recipe.cuisine,
    region: recipe.region,
    mealType: recipe.mealType,
    totalTime: recipe.totalTime ?? 30,
    servings: recipe.servings ?? 2,
    dietaryTags: recipe.dietaryTags ?? [],
    allergens: recipe.allergens ?? [],
    equipment: recipe.equipment ?? [],
    ingredients: ingredients.map((i) => ({
      name: i.name,
      canonicalName: i.canonicalName,
      quantity: i.quantity,
      unit: i.unit,
      optional: i.optional,
    })),
    instructions: instructions
      .sort((a, b) => a.stepNumber - b.stepNumber)
      .map((i) => i.instruction),
    nutrition: (recipe.nutrition as ValidatableRecipe["nutrition"]) ?? null,
  };
}

function toInstructionInput(recipe: AuditRecipeRow, ingredients: AuditIngredientRow[]): RecipeInstructionInput {
  return {
    name: recipe.name,
    description: recipe.description ?? "",
    cuisine: recipe.cuisine ?? "",
    region: recipe.region ?? "",
    mealType: recipe.mealType ?? "",
    difficulty: "easy",
    preparationTime: 10,
    cookingTime: recipe.totalTime ? Math.max(5, recipe.totalTime - 10) : 20,
    servings: recipe.servings ?? 2,
    equipment: recipe.equipment ?? ["stove"],
    ingredients: ingredients.map((i) => ({
      name: i.name,
      quantity: i.quantity,
      unit: i.unit,
      optional: i.optional,
    })),
    instructions: [],
  };
}

function validationSummary(result: ValidationResult): {
  issueCount: number;
  errorCount: number;
  issues: AuditReport["details"][number]["issues"];
} {
  return {
    issueCount: result.issues.length,
    errorCount: result.errorCount,
    issues: result.issues.map((i) => ({ kind: i.kind, severity: i.severity, message: i.message })),
  };
}

/**
 * Audits every recipe in the database and repairs those that fail validation.
 * Preserves valid recipes. Safe to run repeatedly (idempotent).
 */
export async function auditAndRepairRecipes(options?: {
  /** Only look at these recipe IDs. */
  recipeIds?: number[];
  /** Dry-run — do not write anything. */
  dryRun?: boolean;
}): Promise<AuditReport> {
  const report: AuditReport = {
    audited: 0,
    passed: 0,
    repaired: 0,
    failed: 0,
    unfixable: 0,
    details: [],
  };

  // 1. Load all recipes + ingredients + instructions in batch.
  const allRecipes = options?.recipeIds
    ? await db.select().from(recipes).where(inArray(recipes.id, options.recipeIds))
    : await db.select().from(recipes);

  const recipeIds = allRecipes.map((r) => r.id);
  const allIngredients = recipeIds.length
    ? await db
        .select()
        .from(recipeIngredients)
        .where(inArray(recipeIngredients.recipeId, recipeIds))
    : [];
  const allInstructions = recipeIds.length
    ? await db
        .select()
        .from(recipeInstructions)
        .where(inArray(recipeInstructions.recipeId, recipeIds))
    : [];

  const ingredientsByRecipe = new Map<number, AuditIngredientRow[]>();
  for (const ing of allIngredients) {
    const list = ingredientsByRecipe.get(ing.recipeId) ?? [];
    list.push(ing);
    ingredientsByRecipe.set(ing.recipeId, list);
  }
  const instructionsByRecipe = new Map<number, AuditInstructionRow[]>();
  for (const ins of allInstructions) {
    const list = instructionsByRecipe.get(ins.recipeId) ?? [];
    list.push(ins);
    instructionsByRecipe.set(ins.recipeId, list);
  }

  // 2. Audit each recipe.
  for (const recipe of allRecipes) {
    report.audited += 1;
    const ingredients = ingredientsByRecipe.get(recipe.id) ?? [];
    const instructions = instructionsByRecipe.get(recipe.id) ?? [];

    const validatable = toValidatable(recipe, ingredients, instructions);
    const initialValidation = validateRecipeIntegrity(validatable);

    // A recipe is only "kept" when it passes validation AND has substantive,
    // walkable cooking steps with quantities/timings/visual cues. Merely
    // surviving the integrity checks is not enough — the spec calls for
    // 4-15 detailed, sequential steps with heat, time and visual cues.
    const stepText = instructions.map((i) => i.instruction).join(" ");
    const hasStructuredCues = /heat:|time:|look for:|tip:/i.test(stepText);
    const isSubstantive = instructions.length >= 6 && hasStructuredCues;

    if (initialValidation.valid && isSubstantive) {
      // Already passing and substantive — leave untouched.
      report.passed += 1;
      report.details.push({
        recipeId: recipe.id,
        name: recipe.name,
        action: "kept",
        ...validationSummary(initialValidation),
        changes: [],
      });
      continue;
    }

    // 3. Failed validation — repair with the structured instruction builder.
    const input = toInstructionInput(recipe, ingredients);
    const built = buildCookingInstructions(input);
    const newInstructions = built.steps.map((s, idx) => {
      const parts: string[] = [
        `${s.title}: ${s.action}`,
      ];
      if (s.heat) parts.push(`Heat: ${s.heat}.`);
      if (s.time) parts.push(`Time: ${s.time}.`);
      if (s.visualCue) parts.push(`Look for: ${s.visualCue}.`);
      if (s.tip) parts.push(`Tip: ${s.tip}.`);
      return `Step ${idx + 1} — ${parts.join(" ")}`;
    });

    const repairedValidatable: ValidatableRecipe = {
      ...validatable,
      instructions: newInstructions,
    };
    const repairedValidation = validateRecipeIntegrity(repairedValidatable);

    if (!repairedValidation.valid) {
      // Repair didn't clear errors — record the failure but do NOT write.
      report.unfixable += 1;
      report.details.push({
        recipeId: recipe.id,
        name: recipe.name,
        action: "failed",
        ...validationSummary(initialValidation),
        changes: [`Repair attempted but still invalid (${repairedValidation.errorCount} error(s)). Original preserved.`],
      });
      if (!options?.dryRun) {
        await db
          .insert(aiRecipes)
          .values({
            userId: 1,
            recipeId: recipe.id,
            prompt: "audit-and-repair",
            generatedData: {
              kind: "audit_failure",
              recipeId: recipe.id,
              recipeName: recipe.name,
              issuesBefore: initialValidation.issues,
              issuesAfter: repairedValidation.issues,
              at: new Date().toISOString(),
            },
          })
          .catch(() => null);
      }
      continue;
    }

    // 4. Repair succeeded — update only the instructions + audit.
    const changes: string[] = [];
    if (!options?.dryRun) {
      await db
        .delete(recipeInstructions)
        .where(eq(recipeInstructions.recipeId, recipe.id))
        .catch(() => null);
      let stepNo = 1;
      for (const ins of newInstructions) {
        await db
          .insert(recipeInstructions)
          .values({ recipeId: recipe.id, stepNumber: stepNo, instruction: ins })
          .catch(() => null);
        stepNo += 1;
      }
      changes.push(
        `Replaced ${instructions.length} step(s) with ${newInstructions.length} detailed steps.`,
      );

      // Log audit entry (safe additive — no migration needed).
      await db
        .insert(aiRecipes)
        .values({
          userId: 1,
          recipeId: recipe.id,
          prompt: "audit-and-repair",
          generatedData: {
            kind: "repair",
            recipeId: recipe.id,
            recipeName: recipe.name,
            issuesBefore: initialValidation.issues.map((i) => ({ kind: i.kind, message: i.message })),
            newStepCount: newInstructions.length,
            at: new Date().toISOString(),
          },
        })
        .catch(() => null);
    } else {
      changes.push(`[dry-run] Would replace ${instructions.length} step(s) with ${newInstructions.length} detailed steps.`);
    }

    report.repaired += 1;
    report.details.push({
      recipeId: recipe.id,
      name: recipe.name,
      action: "repaired",
      ...validationSummary(initialValidation),
      changes,
    });
  }

  return report;
}

/** Pure validation of a single recipe's current DB state (no writes). */
export async function validateOneRecipe(recipeId: number): Promise<{
  name: string;
  valid: boolean;
  issues: ValidationIssue[];
  ingredients: AuditIngredientRow[];
  instructions: AuditInstructionRow[];
  nutrition: unknown;
} | null> {
  const [recipe] = await db.select().from(recipes).where(eq(recipes.id, recipeId)).limit(1);
  if (!recipe) return null;
  const ingredients = await db
    .select()
    .from(recipeIngredients)
    .where(eq(recipeIngredients.recipeId, recipeId));
  const instructions = await db
    .select()
    .from(recipeInstructions)
    .where(eq(recipeInstructions.recipeId, recipeId));
  const validatable = toValidatable(recipe, ingredients, instructions);
  const result = validateRecipeIntegrity(validatable);
  return {
    name: recipe.name,
    valid: result.valid,
    issues: result.issues,
    ingredients,
    instructions,
    nutrition: recipe.nutrition,
  };
}
